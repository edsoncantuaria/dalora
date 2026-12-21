import { describe, expect, it } from "vitest";
import { deflateRawSync, deflateSync } from "node:zlib";
import { createHmac } from "node:crypto";
import { Db } from "../src/db.js";
import { createApp, type AppDeps } from "../src/app.js";
import { chunkText, cosine, hybridSearch, validateAnswer, type ChunkRow } from "../src/domain.js";
import { extractDocument } from "../src/extract.js";
import { pixCode } from "../src/payments.js";
import type { AiProvider } from "../src/ai.js";

const MANUAL = `# Política de reembolso

## Prazos
O cliente pode pedir reembolso em até 30 dias corridos após a compra. O valor volta pelo mesmo meio de pagamento em até 10 dias úteis.

## Exceções
Produtos personalizados não entram na política de reembolso, salvo defeito de fabricação comprovado.

# Garantia

## Cobertura
A garantia cobre defeitos de fabricação por 12 meses a partir da entrega do produto ao cliente final.`;

function fakeAi(overrides: Partial<AiProvider> = {}): AiProvider {
  return {
    configured: false,
    async embed(texts) { return texts.map(() => []); },
    async answer() { throw new Error("sem IA"); },
    ...overrides,
  };
}
function makeApp(ai: AiProvider = fakeAi(), extra: Partial<AppDeps> = {}) {
  const db = new Db(":memory:");
  const sent: { to: string; subject: string; text: string }[] = [];
  const app = createApp({
    db,
    mailer: {
      configured: true,
      async send(to, subject, text) { sent.push({ to, subject, text }); },
    },
    ai,
    paymentEnv: { pixKey: "empresa@exemplo.com.br", pixCity: "SAO PAULO", stripeKey: "", mercadoPagoToken: "" },
    fetchFn: async () => new Response("{}", { status: 200 }),
    ...extra,
  });
  return { app, db, sent };
}
async function register(app: ReturnType<typeof createApp>, email = "ana@empresa.com.br") {
  const res = await app.request("/api/auth/register", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Ana Prado", email, password: "senha-forte-1", companyName: "Empresa Exemplo" }),
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
  return { res, cookie };
}
function auth(cookie: string) {
  return { "Content-Type": "application/json", cookie };
}
async function uploadManual(app: ReturnType<typeof createApp>, cookie: string) {
  return app.request("/api/documents", {
    method: "POST", headers: auth(cookie),
    body: JSON.stringify({
      title: "Manual do cliente", filename: "manual.md", collectionId: null,
      contentBase64: Buffer.from(MANUAL).toString("base64"),
    }),
  });
}

describe("chunking e busca híbrida", () => {
  it("mantém página e seção em cada trecho", () => {
    const chunks = chunkText("# A\n\nPrimeiro texto com tamanho suficiente para virar trecho.\f# B\n\nSegundo texto também com tamanho suficiente aqui.");
    expect(chunks[0]?.page).toBe(1);
    expect(chunks.at(-1)?.page).toBe(2);
    expect(chunks.at(-1)?.section).toBe("B");
  });
  it("cosseno e híbrida colocam o trecho certo no topo", () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    const rows: ChunkRow[] = [
      { id: "a", documentId: "d1", collectionId: null, idx: 0, page: 1, section: "Prazos", text: "reembolso em até 30 dias corridos", embedding: JSON.stringify([1, 0]), documentTitle: "Manual" },
      { id: "b", documentId: "d1", collectionId: null, idx: 1, page: 2, section: "Garantia", text: "garantia de 12 meses para defeitos", embedding: JSON.stringify([0, 1]), documentTitle: "Manual" },
    ];
    const scored = hybridSearch("qual o prazo de reembolso?", rows, [0.9, 0.1]);
    expect(scored[0]?.chunk.id).toBe("a");
    expect(scored[0]?.semantic).not.toBeNull();
  });
  it("resposta sem citação válida não passa", () => {
    expect(validateAnswer("São 30 dias [1].", 2)).toBe(true);
    expect(validateAnswer("São 30 dias.", 2)).toBe(false);
    expect(validateAnswer("São 30 dias [9].", 2)).toBe(false);
  });
});

describe("extração real de documentos", () => {
  it("lê TXT e Markdown com páginas", () => {
    expect(extractDocument("a.md", Buffer.from(MANUAL)).kind).toBe("md");
    expect(extractDocument("a.txt", Buffer.from("página um\f página dois")).pages).toBe(2);
  });
  it("extrai texto de PDF com stream comprimido", () => {
    const content = "BT (Prazo de reembolso de 30 dias) Tj ET";
    const stream = deflateSync(Buffer.from(content));
    const pdf = Buffer.concat([
      Buffer.from(`%PDF-1.4\n1 0 obj << /Length ${stream.length} /Filter /FlateDecode >> stream\n`),
      stream,
      Buffer.from("\nendstream endobj\n%%EOF"),
    ]);
    const extracted = extractDocument("manual.pdf", pdf);
    expect(extracted.text).toContain("Prazo de reembolso de 30 dias");
    expect(extracted.pages).toBe(1);
  });
  it("extrai parágrafos e títulos de DOCX", () => {
    const xml = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>` +
      `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Reembolso</w:t></w:r></w:p>` +
      `<w:p><w:r><w:t>O prazo é de 30 dias corridos para o cliente.</w:t></w:r></w:p>` +
      `</w:body></w:document>`;
    const docx = zipStore("word/document.xml", Buffer.from(xml));
    const extracted = extractDocument("manual.docx", docx);
    expect(extracted.text).toContain("# Reembolso");
    expect(extracted.text).toContain("30 dias");
  });
  it("recusa formato fora da lista", () => {
    expect(() => extractDocument("planilha.xlsx", Buffer.from("x"))).toThrow(/PDF, DOCX, TXT/);
  });
});

function zipStore(name: string, data: Buffer): Buffer {
  const compressed = deflateRawSync(data);
  const nameBuffer = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuffer.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10); central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBuffer.length, 28);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + nameBuffer.length, 12);
  eocd.writeUInt32LE(local.length + nameBuffer.length + compressed.length, 16);
  return Buffer.concat([local, nameBuffer, compressed, central, nameBuffer, eocd]);
}

describe("conta, documentos e perguntas", () => {
  it("registra, envia verificação e indexa o manual", async () => {
    const { app, sent } = makeApp();
    const { res, cookie } = await register(app);
    expect(res.status).toBe(201);
    expect(sent[0]?.subject).toContain("Confirme");
    const up = await uploadManual(app, cookie);
    expect(up.status).toBe(201);
    const body = (await up.json()) as { document: { chunks: number } };
    expect(body.document.chunks).toBeGreaterThan(0);
  });
  it("sem chave de IA: busca lexical com citações e aviso claro, sem inventar", async () => {
    const { app } = makeApp();
    const { cookie } = await register(app);
    await uploadManual(app, cookie);
    const res = await app.request("/api/ask", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ question: "Qual é o prazo de reembolso?", locale: "pt-BR" }),
    });
    const body = (await res.json()) as { status: string; answer: string | null; message: string; citations: { excerpt: string; page: number }[] };
    expect(body.status).toBe("lexical");
    expect(body.answer).toBeNull();
    expect(body.message).toContain("indisponível");
    expect(body.citations[0]?.excerpt).toContain("30 dias");
  });
  it("sem fonte nos documentos: recusa clara e nenhuma citação", async () => {
    const { app } = makeApp();
    const { cookie } = await register(app);
    await uploadManual(app, cookie);
    const res = await app.request("/api/ask", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ question: "Qual é a receita de bolo de cenoura da cantina?", locale: "pt-BR" }),
    });
    const body = (await res.json()) as { status: string; answer: string; citations: unknown[] };
    expect(body.status).toBe("refused");
    expect(body.answer).toContain("Sem fonte nos documentos");
    expect(body.citations).toHaveLength(0);
  });
  it("com dublê de embeddings e gerador: resposta citada e avaliação registrada", async () => {
    const ai = fakeAi({
      configured: true,
      async embed(texts) {
        return texts.map((text) => (text.toLowerCase().includes("reembolso") ? [1, 0] : [0, 1]));
      },
      async answer(_question, citations) {
        return `Você tem até 30 dias corridos para pedir o reembolso [${citations[0]?.n}].`;
      },
    });
    const { app } = makeApp(ai);
    const { cookie } = await register(app);
    await uploadManual(app, cookie);
    const res = await app.request("/api/ask", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ question: "Qual é o prazo de reembolso?", locale: "pt-BR" }),
    });
    const body = (await res.json()) as { id: string; status: string; answer: string; citations: { chunkId: string }[] };
    expect(body.status).toBe("answered");
    expect(body.answer).toContain("[1]");
    const chunkRes = await app.request(`/api/chunks/${body.citations[0]?.chunkId}`, { headers: auth(cookie) });
    expect(chunkRes.status).toBe(200);
    const rating = await app.request(`/api/questions/${body.id}/rating`, {
      method: "POST", headers: auth(cookie), body: JSON.stringify({ rating: 1 }),
    });
    expect(rating.status).toBe(200);
    const audit = await app.request("/api/audit", { headers: auth(cookie) });
    const auditBody = (await audit.json()) as { audit: { action: string }[] };
    expect(auditBody.audit.some((a) => a.action === "question.asked")).toBe(true);
    expect(auditBody.audit.some((a) => a.action === "question.rated")).toBe(true);
  });
  it("resposta gerada sem citação é descartada", async () => {
    const ai = fakeAi({
      configured: true,
      async answer() { return "São 45 dias, confia."; },
    });
    const { app } = makeApp(ai);
    const { cookie } = await register(app);
    await uploadManual(app, cookie);
    const res = await app.request("/api/ask", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ question: "Qual é o prazo de reembolso?", locale: "pt-BR" }),
    });
    const body = (await res.json()) as { status: string; answer: string | null };
    expect(body.status).toBe("lexical");
    expect(body.answer).toBeNull();
  });
  it("coleção com papel mínimo esconde documento de leitor", async () => {
    const { app } = makeApp();
    const { cookie } = await register(app);
    const colRes = await app.request("/api/collections", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ name: "Diretoria", description: "", minRole: "admin" }),
    });
    const col = (await colRes.json()) as { collection: { id: string } };
    await app.request("/api/documents", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({
        title: "Segredo", filename: "segredo.md", collectionId: col.collection.id,
        contentBase64: Buffer.from("# Sigilo\n\nO bônus da diretoria é de 40 por cento sobre o salário anual.").toString("base64"),
      }),
    });
    const { cookie: readerCookie } = await register(app, "leitor@empresa.com.br");
    // leitor entra na empresa como viewer
    await app.request("/api/members", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ email: "leitor@empresa.com.br", role: "viewer" }),
    });
    const login = await app.request("/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "leitor@empresa.com.br", password: "senha-forte-1" }),
    });
    const loginCookie = login.headers.get("set-cookie")?.split(";")[0] ?? readerCookie;
    const ask = await app.request("/api/ask", {
      method: "POST", headers: auth(loginCookie),
      body: JSON.stringify({ question: "Qual é o bônus da diretoria?", locale: "pt-BR" }),
    });
    const body = (await ask.json()) as { status: string };
    expect(body.status).toBe("refused");
  });
  it("reindexação reconstrói os trechos", async () => {
    const { app } = makeApp();
    const { cookie } = await register(app);
    const up = await uploadManual(app, cookie);
    const doc = (await up.json()) as { document: { id: string } };
    const res = await app.request(`/api/documents/${doc.document.id}/reindex`, {
      method: "POST", headers: auth(cookie), body: "{}",
    });
    expect(res.status).toBe(200);
  });
  it("recuperação de senha envia e-mail e troca a senha", async () => {
    const { app, sent } = makeApp();
    await register(app);
    await app.request("/api/auth/forgot", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "ana@empresa.com.br" }),
    });
    const link = /reset=([\w-]+)/.exec(sent.at(-1)?.text ?? "")?.[1] ?? "";
    expect(link).toContain("rst_");
    const res = await app.request("/api/auth/token", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "reset", token: link, password: "nova-senha-2" }),
    });
    expect(res.status).toBe(200);
  });
});

describe("cobrança", () => {
  it("Pix gera copia-e-cola com CRC e aceita parte do valor em parcelas", async () => {
    expect(pixCode("a@b.com", "Empresa", "SAO PAULO", 4900, "sub_1")).toMatch(/^000201/);
    const { app } = makeApp();
    const { cookie } = await register(app);
    const res = await app.request("/api/billing/checkout", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ plan: "pro", provider: "pix", amountCents: 7450, installments: 12 }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { subscription: { pixCode: string; installments: number } };
    expect(body.subscription.pixCode).toContain("BR.GOV.BCB.PIX");
    expect(body.subscription.installments).toBe(12);
  });
  it("webhook Pix assinado confirma e é idempotente", async () => {
    process.env.PIX_WEBHOOK_SECRET = "segredo-teste";
    const { app } = makeApp();
    const { cookie } = await register(app);
    const checkout = await app.request("/api/billing/checkout", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ plan: "starter", provider: "pix", amountCents: 4900, installments: 1 }),
    });
    const sub = (await checkout.json()) as { subscription: { id: string } };
    const payload = JSON.stringify({ id: "evt-1", subscriptionId: sub.subscription.id, status: "paid" });
    const signature = createHmac("sha256", "segredo-teste").update(payload).digest("hex");
    const bad = await app.request("/api/webhooks/pix", {
      method: "POST", headers: { "x-pix-signature": "00" }, body: payload,
    });
    expect(bad.status).toBe(400);
    const ok = await app.request("/api/webhooks/pix", {
      method: "POST", headers: { "x-pix-signature": signature }, body: payload,
    });
    expect(ok.status).toBe(200);
    const dup = await app.request("/api/webhooks/pix", {
      method: "POST", headers: { "x-pix-signature": signature }, body: payload,
    });
    expect(((await dup.json()) as { duplicate: boolean }).duplicate).toBe(true);
    const billing = await app.request("/api/billing", { headers: auth(cookie) });
    const list = (await billing.json()) as { subscriptions: { status: string }[] };
    expect(list.subscriptions[0]?.status).toBe("paid");
    delete process.env.PIX_WEBHOOK_SECRET;
  });
  it("sem configuração do provedor, erro claro em vez de cobrança falsa", async () => {
    const { app } = makeApp();
    const { cookie } = await register(app);
    const res = await app.request("/api/billing/checkout", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ plan: "pro", provider: "stripe", amountCents: 14900, installments: 3 }),
    });
    expect(res.status).toBe(503);
  });
  it("cancela cobrança pendente preservando o registro; paga não se cancela", async () => {
    process.env.PIX_WEBHOOK_SECRET = "segredo-teste";
    const { app } = makeApp();
    const { cookie } = await register(app);
    const checkout = await app.request("/api/billing/checkout", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ plan: "starter", provider: "pix", amountCents: 4900, installments: 1 }),
    });
    const sub = (await checkout.json()) as { subscription: { id: string } };
    const cancel = await app.request(`/api/billing/${sub.subscription.id}/cancel`, {
      method: "POST", headers: auth(cookie), body: "{}",
    });
    expect(cancel.status).toBe(200);
    const again = await app.request(`/api/billing/${sub.subscription.id}/cancel`, {
      method: "POST", headers: auth(cookie), body: "{}",
    });
    expect(again.status).toBe(400);
    const list = await app.request("/api/billing", { headers: auth(cookie) });
    const rows = (await list.json()) as { subscriptions: { status: string; paidCents: number }[] };
    expect(rows.subscriptions[0]?.status).toBe("canceled");
    expect(rows.subscriptions[0]?.paidCents).toBe(0);
    // paga por webhook: cancelamento é recusado e o pago permanece
    const checkout2 = await app.request("/api/billing/checkout", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ plan: "pro", provider: "pix", amountCents: 7450, installments: 3 }),
    });
    const sub2 = (await checkout2.json()) as { subscription: { id: string } };
    const payload = JSON.stringify({ id: "evt-cancel", subscriptionId: sub2.subscription.id, status: "paid" });
    const signature = createHmac("sha256", "segredo-teste").update(payload).digest("hex");
    await app.request("/api/webhooks/pix", { method: "POST", headers: { "x-pix-signature": signature }, body: payload });
    const cancelPaid = await app.request(`/api/billing/${sub2.subscription.id}/cancel`, {
      method: "POST", headers: auth(cookie), body: "{}",
    });
    expect(cancelPaid.status).toBe(400);
    const paid = (await (await app.request("/api/billing", { headers: auth(cookie) })).json()) as { subscriptions: { status: string; paidCents: number }[] };
    expect(paid.subscriptions.find((s) => s.status === "paid")?.paidCents).toBe(7450);
    delete process.env.PIX_WEBHOOK_SECRET;
  });
});

describe("ciclo de vida do documento e coleção", () => {
  it("arquiva documento, some da busca e volta ao restaurar", async () => {
    const { app } = makeApp();
    const { cookie } = await register(app);
    const up = await uploadManual(app, cookie);
    const doc = (await up.json()) as { document: { id: string } };
    const ask1 = await app.request("/api/ask", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ question: "Qual é o prazo de reembolso?" }),
    });
    expect(((await ask1.json()) as { status: string }).status).toBe("lexical");
    const archived = await app.request(`/api/documents/${doc.document.id}/archive`, {
      method: "POST", headers: auth(cookie), body: "{}",
    });
    expect(archived.status).toBe(200);
    const ask2 = await app.request("/api/ask", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ question: "Qual é o prazo de reembolso?" }),
    });
    expect(((await ask2.json()) as { status: string }).status).toBe("refused");
    const list = await app.request("/api/documents", { headers: auth(cookie) });
    const rows = (await list.json()) as { documents: { status: string }[] };
    expect(rows.documents[0]?.status).toBe("archived");
    await app.request(`/api/documents/${doc.document.id}/restore`, { method: "POST", headers: auth(cookie), body: "{}" });
    const ask3 = await app.request("/api/ask", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ question: "Qual é o prazo de reembolso?" }),
    });
    expect(((await ask3.json()) as { status: string }).status).toBe("lexical");
  });
  it("edição troca o conteúdo, reindexa e a resposta segue o texto novo", async () => {
    const { app } = makeApp();
    const { cookie } = await register(app);
    const up = await uploadManual(app, cookie);
    const doc = (await up.json()) as { document: { id: string } };
    const novo = "# Política de reembolso\n\n## Prazos\nO reembolso vale 45 dias corridos após a compra aprovada.";
    const edit = await app.request(`/api/documents/${doc.document.id}`, {
      method: "PUT", headers: auth(cookie),
      body: JSON.stringify({
        filename: "manual-v2.md",
        contentBase64: Buffer.from(novo).toString("base64"),
      }),
    });
    expect(edit.status).toBe(200);
    const velho = await app.request("/api/ask", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ question: "Qual é o prazo de reembolso?" }),
    });
    const velhoBody = (await velho.json()) as { status: string; citations: { excerpt: string }[] };
    expect(velhoBody.citations.every((c) => !c.excerpt.includes("30 dias corridos"))).toBe(true);
    expect(velhoBody.citations[0]?.excerpt).toContain("45 dias corridos");
    const noFile = await app.request(`/api/documents/${doc.document.id}`, {
      method: "PUT", headers: auth(cookie), body: JSON.stringify({ filename: "x.md" }),
    });
    expect(noFile.status).toBe(400);
  });
  it("coleção edita nome, descrição e papel mínimo", async () => {
    const { app } = makeApp();
    const { cookie } = await register(app);
    const colRes = await app.request("/api/collections", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ name: "Jurídico", description: "", minRole: "viewer" }),
    });
    const col = (await colRes.json()) as { collection: { id: string } };
    const edit = await app.request(`/api/collections/${col.collection.id}`, {
      method: "PUT", headers: auth(cookie),
      body: JSON.stringify({ name: "Contratos", description: "Contratos assinados", minRole: "editor" }),
    });
    expect(edit.status).toBe(200);
    const list = await app.request("/api/collections", { headers: auth(cookie) });
    const rows = (await list.json()) as { collections: { name: string; minRole: string }[] };
    expect(rows.collections[0]?.name).toBe("Contratos");
    expect(rows.collections[0]?.minRole).toBe("editor");
  });
  it("exporta perguntas, documentos e auditoria em csv e json", async () => {
    const { app } = makeApp();
    const first = await register(app);
    const companyId = ((await first.res.json()) as { company: { id: string } }).company.id;
    const { cookie } = first;
    await uploadManual(app, cookie);
    await app.request("/api/ask", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ question: "Qual é o prazo de reembolso?" }),
    });
    const csv = await app.request("/api/export/questions", { headers: auth(cookie) });
    expect(csv.status).toBe(200);
    expect(await csv.text()).toContain("question");
    const json = await app.request("/api/export/documents?format=json", { headers: auth(cookie) });
    const jsonBody = (await json.json()) as { documents: { title: string }[] };
    expect(jsonBody.documents[0]?.title).toBe("Manual do cliente");
    const auditCsv = await app.request("/api/export/audit", { headers: auth(cookie) });
    expect(auditCsv.status).toBe(200);
    expect(await auditCsv.text()).toContain("document.uploaded");
    // papel menor: auditoria não exporta — a segunda conta entra na empresa por troca de contexto
    await register(app, "outro@empresa.com.br");
    await app.request("/api/members", {
      method: "POST", headers: auth(cookie),
      body: JSON.stringify({ email: "outro@empresa.com.br", role: "viewer" }),
    });
    const login = await app.request("/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "outro@empresa.com.br", password: "senha-forte-1" }),
    });
    const viewerCookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
    const switched = await app.request("/api/auth/company", {
      method: "POST", headers: { "Content-Type": "application/json", cookie: viewerCookie },
      body: JSON.stringify({ companyId }),
    });
    expect(switched.status).toBe(200);
    const switchedCookie = switched.headers.get("set-cookie")?.split(";")[0] ?? viewerCookie;
    const denied = await app.request("/api/export/audit", { headers: { cookie: switchedCookie } });
    expect(denied.status).toBe(403);
  });
});

import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const MANUAL = `# Política de reembolso

## Prazos
O cliente pode pedir reembolso em até 30 dias corridos após a compra. O valor volta pelo mesmo meio de pagamento.

# Garantia

## Cobertura
A garantia cobre defeitos de fabricação por 12 meses a partir da entrega.`;

const MANUAL_V2 = `# Política de reembolso

## Prazos
O reembolso vale 45 dias corridos após a compra aprovada. O valor volta pelo mesmo meio de pagamento.`;

const PIX_SECRET = "segredo-e2e-pix";

async function ask(page: Page, question: string) {
  await page.getByPlaceholder(/prazo de reembolso/).fill(question);
  await page.getByRole("button", { name: "Perguntar aos documentos" }).click();
}

test("jornada completa com dado criado: coleção, documento, resposta citada, recusa, avaliação, edição, arquivo, cobrança, exportação e relogar", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  const email = `ana-${Date.now()}@empresa.com.br`;

  // landing: prova interativa visível, sem demo falso
  await page.goto("/");
  await expect(page.getByText(/A busca lexical mostra os trechos/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /resposta sai do documento/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Qual é o prazo de reembolso\?/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /Qual é a política de home office\?/ }).click();
  await expect(page.getByText(/resposta recusada, zero citação/)).toBeVisible();
  await page.getByRole("button", { name: /Qual é o prazo de reembolso\?/ }).click();
  await expect(page.getByText(/30 dias corridos/).first()).toBeVisible();

  // cadastro
  await page.getByRole("button", { name: "Criar base" }).first().click();
  await page.getByLabel("Nome", { exact: true }).fill("Ana Prado");
  await page.getByLabel("Nome da empresa").fill("Empresa Exemplo");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("senha-forte-1");
  await page.getByRole("dialog").getByRole("button", { name: "Criar base" }).click();
  await expect(page.getByRole("heading", { name: /Pergunta aos documentos/ })).toBeVisible();

  // coleção com papel mínimo criada no fluxo
  await page.getByRole("button", { name: /Coleções/ }).first().click();
  await page.getByRole("button", { name: "Criar coleção" }).click();
  await page.getByLabel("Nome da coleção").fill("Contratos");
  await page.getByLabel("Descrição").fill("Contratos assinados com fornecedores");
  await page.getByRole("dialog").getByRole("button", { name: "Criar coleção" }).click();
  await expect(page.getByText("Coleção criada.")).toBeVisible();
  await expect(page.getByRole("cell", { name: /Contratos/ }).first()).toBeVisible();

  // documento criado no fluxo, aparece na coleção e na busca
  await page.getByRole("button", { name: /Documentos/ }).first().click();
  await page.getByRole("button", { name: "Enviar documento" }).first().click();
  const uploadDialog = page.getByRole("dialog");
  await uploadDialog.getByLabel("Título do documento").fill("Manual do cliente");
  await uploadDialog.locator('input[type="file"]').setInputFiles({
    name: "manual.md", mimeType: "text/markdown", buffer: Buffer.from(MANUAL),
  });
  await uploadDialog.getByRole("button", { name: "Coleções" }).click();
  await page.getByRole("option", { name: "Geral" }).click();
  await uploadDialog.getByRole("button", { name: "Enviar e indexar" }).click();
  await expect(page.getByText(/Documento indexado: \d+ trechos · \d+ páginas/)).toBeVisible();
  await expect(page.getByRole("cell", { name: /Manual do cliente/ }).first()).toBeVisible();
  await expect(page.getByRole("cell", { name: "Geral", exact: true })).toBeVisible();

  // pergunta sobre o fato criado: trecho citado com página correta
  await page.getByRole("button", { name: /Perguntar/ }).first().click();
  await ask(page, "Qual é o prazo de reembolso?");
  await expect(page.getByText(/Resposta generativa indisponível/)).toBeVisible();
  await expect(page.getByText(/OPENROUTER_API_KEY/)).toHaveCount(0);
  await expect(page.getByText(/30 dias corridos/).first()).toBeVisible();
  await expect(page.getByText(/página 1 · seção: Prazos/).first()).toBeVisible();

  // citação clicável abre o trecho exato na gaveta de fontes: a primeira vem ativa, a segunda assume
  await expect(page.locator(".source-card.active")).toContainText("30 dias");
  await page.locator(".source-card").nth(1).click();
  await expect(page.locator(".source-card.active").first()).toBeVisible();
  await expect(page.locator(".source-card").first()).not.toHaveClass(/active/);
  await page.locator(".footnote-btn").first().click();
  await expect(page.locator(".footnote-btn.active")).toBeVisible();
  await expect(page.locator(".source-card.active").first()).toContainText("30 dias");

  // avaliação útil registrada e visível na auditoria
  await page.getByRole("radio", { name: "Útil", exact: true }).click();
  await expect(page.getByText("Avaliação registrada.").first()).toBeVisible();

  // sem fonte: recusa clara, zero citações
  await ask(page, "Qual é a receita de bolo de cenoura?");
  await expect(page.getByText(/Sem fonte — resposta recusada/)).toBeVisible();
  await expect(page.getByText(/Sem fonte nos documentos/)).toBeVisible();
  await expect(page.locator(".footnote-list")).toHaveCount(0);

  // auditoria guarda pergunta, recusa e avaliação
  await page.getByRole("button", { name: /Auditoria/ }).first().click();
  await expect(page.getByRole("button", { name: "Qual é o prazo de reembolso?", exact: true })).toBeVisible();
  await expect(page.getByText("question.asked")).toHaveCount(0);
  await page.getByRole("button", { name: "Ver registro de ações" }).click();
  await expect(page.getByText("question.asked").first()).toBeVisible();
  await expect(page.getByText("question.rated").first()).toBeVisible();

  // exportação contém o dado criado
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Exportar perguntas · CSV/ }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain("dalora-questions");
  const stream = await download.createReadStream();
  const csv = await new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    stream.on("error", reject);
  });
  expect(csv).toContain("Qual é o prazo de reembolso?");

  // edição troca o fato: o antigo some da resposta
  await page.getByRole("button", { name: /Documentos/ }).first().click();
  await page.getByRole("button", { name: /Mais ações: Manual do cliente/ }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  const editDialog = page.getByRole("dialog");
  await editDialog.locator('input[type="file"]').setInputFiles({
    name: "manual-v2.md", mimeType: "text/markdown", buffer: Buffer.from(MANUAL_V2),
  });
  await editDialog.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Documento editado e reindexado.")).toBeVisible();
  await page.getByRole("button", { name: /Perguntar/ }).first().click();
  await ask(page, "Qual é o prazo de reembolso?");
  await expect(page.getByText(/45 dias corridos/).first()).toBeVisible();
  await expect(page.getByText(/30 dias corridos/)).toHaveCount(0);

  // arquivar com desfazer: fora da busca e de volta
  await page.getByRole("button", { name: /Documentos/ }).first().click();
  await page.getByRole("button", { name: /Mais ações: Manual do cliente/ }).click();
  await page.getByRole("menuitem", { name: "Arquivar" }).click();
  await expect(page.getByText(/Documento arquivado — fora da busca\./)).toBeVisible();
  await page.getByRole("radio", { name: "Arquivados" }).click();
  await expect(page.getByRole("row", { name: /Manual do cliente/ })).toHaveCount(1);
  await page.getByRole("radio", { name: "Indexados" }).click();
  await expect(page.getByText(/nenhum documento corresponde ao filtro/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Desfazer" })).toBeVisible();
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByText("Documento de volta à busca.")).toBeVisible();

  // cobrança: parcial em pix, recibo com pago e saldo, cancelamento preservando registro
  await page.getByRole("button", { name: /Cobrança/ }).first().click();
  await page.getByLabel("Valor do pagamento agora (R$)").fill("74.50");
  await page.getByRole("button", { name: "Parcelas" }).click();
  await page.getByRole("option", { name: "3x" }).click();
  await page.getByRole("button", { name: "Gerar cobrança" }).click();
  await expect(page.getByText(/Pix copia e cola/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Recibo" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Recibo" }).first().click();
  const receipt = page.getByRole("dialog");
  await expect(receipt).toContainText("Recibo da cobrança");
  await expect(receipt).toContainText("Pendente");
  await receipt.getByRole("button", { name: "Fechar" }).click();
  // pagamento via webhook pix assinado (fluxo real do provedor)
  const list = await page.request.get("/api/billing");
  const subs = (await list.json()) as { subscriptions: { id: string; status: string; paidCents: number }[] };
  const pending = subs.subscriptions.find((s) => s.status === "pending");
  expect(pending).toBeTruthy();
  const payload = JSON.stringify({ id: `evt-${pending!.id}`, subscriptionId: pending!.id, status: "paid" });
  const signature = createHmac("sha256", PIX_SECRET).update(payload).digest("hex");
  const hook = await page.request.post("/api/webhooks/pix", {
    headers: { "x-pix-signature": signature }, data: payload,
  });
  expect(hook.status()).toBe(200);
  await page.reload();
  await page.getByRole("button", { name: /Cobrança/ }).first().click();
  await expect(page.getByText("Pago", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Recibo" }).first().click();
  await expect(page.getByRole("dialog")).toContainText("R$ 74,50");
  await page.getByRole("dialog").getByRole("button", { name: "Fechar" }).click();
  // segunda cobrança pendente: cancelar preserva o registro
  await page.getByRole("button", { name: "Gerar cobrança" }).click();
  await expect(page.getByText(/Pix copia e cola/).first()).toBeVisible();
  await page.getByRole("button", { name: "Cancelar cobrança" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar cobrança" }).click();
  await expect(page.getByText(/Cobrança cancelada — o pago permanece no recibo\./)).toBeVisible();
  await expect(page.getByText("Cancelada").first()).toBeVisible();

  // sair e relogar: tudo persiste
  await page.getByRole("button", { name: "Ana Prado" }).click();
  await page.getByRole("menuitem", { name: "Sair" }).click();
  await expect(page.getByRole("heading", { name: /resposta sai do documento/i })).toBeVisible();
  await page.getByRole("button", { name: "Entrar" }).first().click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("senha-forte-1");
  await page.getByRole("dialog").getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /Pergunta aos documentos/ })).toBeVisible();
  await page.getByRole("button", { name: /Documentos/ }).first().click();
  await expect(page.getByRole("cell", { name: /Manual do cliente/ }).first()).toBeVisible();

  // outra conta não vê nada da primeira empresa
  const otherContext = await page.context().browser().newContext();
  const other = await otherContext.newPage();
  const otherEmail = `bruno-${Date.now()}@outraempresa.com.br`;
  await other.goto("/");
  await other.getByRole("button", { name: "Criar base" }).first().click();
  await other.getByLabel("Nome", { exact: true }).fill("Bruno Lima");
  await other.getByLabel("Nome da empresa").fill("Outra Empresa");
  await other.getByLabel("E-mail").fill(otherEmail);
  await other.getByLabel("Senha").fill("senha-forte-2");
  await other.getByRole("dialog").getByRole("button", { name: "Criar base" }).click();
  await other.getByRole("button", { name: /Documentos/ }).first().click();
  await expect(other.getByText("Nenhum documento enviado ainda.")).toBeVisible();
  await other.close();
  await otherContext.close();

  expect(errors).toEqual([]);
});

test("larguras sem overflow horizontal", async ({ page }) => {
  for (const width of [390, 768, 1366, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow, `largura ${width}`).toBe(false);
  }
});

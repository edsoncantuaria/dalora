const MANUAL = `# Política de reembolso

## Prazos
O cliente pode pedir reembolso em até 30 dias corridos após a compra. O valor volta pelo mesmo meio de pagamento em até 10 dias úteis após a aprovação.

## Exceções
Produtos personalizados não entram na política de reembolso, salvo defeito de fabricação comprovado pela nossa assistência.

# Garantia

## Cobertura
A garantia cobre defeitos de fabricação por 12 meses a partir da entrega do produto ao cliente final, sem custo de peças.

## Como aciono
O chamado abre no canal de suporte com a nota fiscal e fotos do defeito. O retorno acontece em até 2 dias úteis.`;

const RH = `# Férias e folgas

## Como pedir férias
O pedido de férias entra com 30 dias de antecedência pelo sistema interno. O gestor aprova em até 5 dias úteis.

## Banco de horas
Horas extras viram banco de horas e a compensação acontece em até 90 dias, combinada antes com o gestor.`;

export async function seedDemo(base) {
  const email = `ana-${Date.now()}@empresa-exemplo.com.br`;
  const register = await fetch(`${base}/api/auth/register`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Ana Prado", email, password: "senha-demo-123",
      companyName: "Empresa Exemplo (demonstração)", locale: "pt-BR",
    }),
  });
  if (!register.ok) throw new Error(`seed register ${register.status}`);
  const cookie = (register.headers.get("set-cookie") ?? "").split(";")[0];
  const headers = { "Content-Type": "application/json", cookie };
  for (const [title, filename, text] of [
    ["Manual do cliente (fictício)", "manual-cliente.md", MANUAL],
    ["Guia de pessoas (fictício)", "guia-pessoas.md", RH],
  ]) {
    const res = await fetch(`${base}/api/documents`, {
      method: "POST", headers,
      body: JSON.stringify({
        title, filename, collectionId: null,
        contentBase64: Buffer.from(text).toString("base64"),
      }),
    });
    if (!res.ok) throw new Error(`seed upload ${res.status}`);
  }
  const ask = await fetch(`${base}/api/ask`, {
    method: "POST", headers,
    body: JSON.stringify({ question: "Qual é o prazo de reembolso para o cliente?", locale: "pt-BR" }),
  });
  if (!ask.ok) throw new Error(`seed ask ${ask.status}`);
  return { cookie, email };
}

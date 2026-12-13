import { expect, test } from "@playwright/test";

const MANUAL = `# Política de reembolso

## Prazos
O cliente pode pedir reembolso em até 30 dias corridos após a compra. O valor volta pelo mesmo meio de pagamento.

# Garantia

## Cobertura
A garantia cobre defeitos de fabricação por 12 meses a partir da entrega.`;

test("landing, conta, documento, pergunta citada, recusa e avaliação", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Pergunto aos meus documentos/ })).toBeVisible();
  await expect(page.getByText("Notas da margem").first()).toBeVisible();

  await page.getByRole("button", { name: "Criar minha base" }).first().click();
  await page.getByLabel("Meu nome").fill("Ana Prado");
  await page.getByLabel("Nome da empresa").fill("Empresa Exemplo");
  await page.getByLabel("Meu e-mail").fill(`ana-${Date.now()}@empresa.com.br`);
  await page.getByLabel("Minha senha").fill("senha-forte-1");
  await page.getByRole("dialog").getByRole("button", { name: "Criar minha base" }).click();
  await expect(page.getByRole("heading", { name: /O que eu quero saber/ })).toBeVisible();

  await page.getByRole("button", { name: /Documentos/ }).click();
  await page.getByLabel("Título do documento").fill("Manual do cliente");
  const fileInput = page.locator('input[type="file"][accept*=".pdf"]');
  await fileInput.setInputFiles({
    name: "manual.md", mimeType: "text/markdown", buffer: Buffer.from(MANUAL),
  });
  await page.getByRole("button", { name: "Enviar e indexar" }).click();
  await expect(page.getByText(/trechos · 1 páginas/)).toBeVisible();
  await expect(page.getByRole("cell", { name: /Manual do cliente/ })).toBeVisible();

  await page.getByRole("button", { name: /Perguntar/ }).click();
  await page.getByPlaceholder(/prazo de reembolso/).fill("Qual é o prazo de reembolso?");
  await page.getByRole("button", { name: "Perguntar aos meus documentos" }).click();
  await expect(page.getByText(/resposta generativa está indisponível/)).toBeVisible();
  await expect(page.getByText(/30 dias corridos/).first()).toBeVisible();

  // citação clicável abre o trecho exato
  await page.locator(".margin-note .note-btn").first().click();
  await expect(page.getByRole("dialog")).toContainText("Trecho exato da fonte");
  await expect(page.getByRole("dialog")).toContainText("30 dias");
  await page.getByRole("button", { name: "Fechar" }).last().click();

  await page.getByRole("button", { name: /Foi útil/ }).click();
  await expect(page.getByText("Obrigado pela avaliação.")).toBeVisible();

  // sem fonte: recusa clara
  await page.getByPlaceholder(/prazo de reembolso/).fill("Qual é a receita de bolo de cenoura?");
  await page.getByRole("button", { name: "Perguntar aos meus documentos" }).click();
  await expect(page.getByText(/Sem fonte — recusei responder/)).toBeVisible();
  await expect(page.getByText(/Não encontrei fonte/)).toBeVisible();

  await page.getByRole("button", { name: /Auditoria/ }).click();
  await expect(page.getByRole("cell", { name: "Qual é o prazo de reembolso?", exact: true })).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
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

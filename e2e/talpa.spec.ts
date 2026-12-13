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
  await expect(page.getByText("Documentos de exemplo são fictícios")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Pergunta aos documentos/ })).toBeVisible();
  await expect(page.getByText("Notas de rodapé").first()).toBeVisible();

  await page.getByRole("button", { name: "Criar base" }).first().click();
  await page.getByLabel("Nome", { exact: true }).fill("Ana Prado");
  await page.getByLabel("Nome da empresa").fill("Empresa Exemplo");
  await page.getByLabel("E-mail").fill(`ana-${Date.now()}@empresa.com.br`);
  await page.getByLabel("Senha").fill("senha-forte-1");
  await page.getByRole("dialog").getByRole("button", { name: "Criar base" }).click();
  await expect(page.getByRole("heading", { name: /Pergunta aos documentos/ })).toBeVisible();

  // nome do usuário no menu do avatar, não no topbar
  await expect(page.getByText("Ana Prado")).toHaveCount(0);
  await page.getByRole("button", { name: "Ana Prado" }).click();
  await expect(page.getByRole("menuitem", { name: "Conta" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Sair" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /Documentos/ }).click();
  await page.getByRole("button", { name: "Enviar documento" }).first().click();
  const uploadDialog = page.getByRole("dialog");
  await uploadDialog.getByLabel("Título do documento").fill("Manual do cliente");
  const fileInput = uploadDialog.locator('input[type="file"][accept*=".pdf"]');
  await fileInput.setInputFiles({
    name: "manual.md", mimeType: "text/markdown", buffer: Buffer.from(MANUAL),
  });
  await uploadDialog.getByRole("button", { name: "Enviar e indexar" }).click();
  await expect(page.getByText(/trechos · 1 páginas/)).toBeVisible();
  await expect(page.getByRole("cell", { name: /Manual do cliente/ }).first()).toBeVisible();

  await page.getByRole("button", { name: /Perguntar/ }).first().click();
  await page.getByPlaceholder(/prazo de reembolso/).fill("Qual é o prazo de reembolso?");
  await page.getByRole("button", { name: "Perguntar aos documentos" }).click();
  await expect(page.getByText(/Resposta generativa indisponível no momento/)).toBeVisible();
  await expect(page.getByText(/OPENROUTER_API_KEY/)).toHaveCount(0);
  await expect(page.getByText(/30 dias corridos/).first()).toBeVisible();

  // nota de rodapé clicável abre o drawer com o trecho exato
  await page.locator(".footnote-item .footnote-btn").first().click();
  await expect(page.getByRole("dialog")).toContainText("Trecho exato da fonte");
  await expect(page.getByRole("dialog")).toContainText("30 dias");
  await page.getByRole("dialog").getByRole("button", { name: "Fechar" }).last().click();

  await page.getByRole("button", { name: /Foi útil/ }).click();
  await expect(page.getByText("Avaliação registrada.").first()).toBeVisible();

  // sem fonte: recusa clara
  await page.getByPlaceholder(/prazo de reembolso/).fill("Qual é a receita de bolo de cenoura?");
  await page.getByRole("button", { name: "Perguntar aos documentos" }).click();
  await expect(page.getByText(/Sem fonte — resposta recusada/)).toBeVisible();
  await expect(page.getByText(/Sem fonte nos documentos/)).toBeVisible();

  await page.getByRole("button", { name: /Auditoria/ }).click();
  await expect(page.getByRole("button", { name: "Qual é o prazo de reembolso?", exact: true })).toBeVisible();

  // registro de ações sob demanda, não tabela permanente
  await expect(page.getByText("question.asked")).toHaveCount(0);
  await page.getByRole("button", { name: "Ver registro de ações" }).click();
  await expect(page.getByText("question.asked").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Ocultar registro de ações" })).toBeVisible();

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

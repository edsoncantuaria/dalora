import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { chromium } from "@playwright/test";
import { seedDemo } from "./seed-demo.mjs";

const PORT = 4187;
const BASE = `http://127.0.0.1:${PORT}`;
rmSync("/tmp/talpa-shots.db", { force: true });
rmSync("/tmp/talpa-shots.db-wal", { force: true });
rmSync("/tmp/talpa-shots.db-shm", { force: true });
mkdirSync("capturas", { recursive: true });
mkdirSync("docs/assets", { recursive: true });

const server = spawn("node", ["dist/main.js"], {
  env: { ...process.env, PORT: String(PORT), TALPA_DB: "/tmp/talpa-shots.db", PIX_KEY: "empresa@exemplo.com.br" },
  stdio: "ignore",
});
try {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* subindo */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const seeded = await seedDemo(BASE);
  const browser = await chromium.launch();
  const [name, value] = seeded.cookie.split("=");
  for (const width of [1440, 1366, 768, 390]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
    await page.goto(BASE);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `capturas/landing-${width}.png` });
    await page.evaluate(() => localStorage.setItem("talpa-session", "1"));
    await page.context().addCookies([{ name, value, url: BASE }]);
    await page.goto(BASE);
    await page.getByRole("heading", { name: /O que eu quero saber/ }).waitFor();
    await page.getByPlaceholder(/prazo de reembolso/).fill("Qual é o prazo de reembolso para o cliente?");
    await page.getByRole("button", { name: "Perguntar aos meus documentos" }).click();
    await page.getByText(/30 dias corridos/).first().waitFor();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `capturas/pergunta-${width}.png` });
    if (width === 1440 || width === 390) {
      await page.getByRole("button", { name: /Documentos/ }).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `capturas/documentos-${width}.png` });
      await page.getByRole("button", { name: /Auditoria/ }).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `capturas/auditoria-${width}.png` });
    }
    await page.close();
  }
  await browser.close();
  copyFileSync("capturas/landing-1440.png", "docs/assets/landing-1440.png");
  copyFileSync("capturas/pergunta-1440.png", "docs/assets/pergunta-1440.png");
  copyFileSync("capturas/documentos-1440.png", "docs/assets/documentos-1440.png");
  process.stdout.write("Capturas gravadas em capturas/ e docs/assets/.\n");
} finally {
  server.kill();
}

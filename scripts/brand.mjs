import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";

/** og.png (1200x630) e ícones 192/512 a partir da identidade — nada de gerador externo. */
mkdirSync("web/public", { recursive: true });

const browser = await chromium.launch();

// og: prova do ciclo de resposta sobre campo de trabalho
const ogHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
  body { margin: 0; width: 1200px; height: 630px; background: #E9EBE8; color: #1A2420;
    font-family: Arial, Helvetica, sans-serif; display: grid; grid-template-columns: 380px 1fr; }
  .left { background: #122E28; color: #F2F6F3; padding: 56px 44px; display: flex; flex-direction: column; }
  .mark { width: 54px; height: 54px; border-radius: 12px; background: rgba(242,246,243,.14);
    display: grid; place-items: center; margin-bottom: 28px; }
  .mark svg { width: 34px; height: 34px; }
  .name { font-size: 40px; font-weight: 700; font-family: Georgia, serif; }
  .desc { margin-top: 14px; font-size: 20px; line-height: 1.45; color: rgba(242,246,243,.82); max-width: 30ch; }
  .right { padding: 52px 56px; display: grid; align-content: start; gap: 20px; }
  .index { display: grid; gap: 10px; }
  .row { display: flex; align-items: baseline; gap: 10px; font-size: 17px; }
  .leader { flex: 1; border-bottom: 2px dotted #C3C9C4; transform: translateY(-4px); }
  .page { font-size: 15px; color: #5B6A62; }
  .sheet { background: #FCFDFC; border: 1px solid #D8DDD9; border-radius: 6px; padding: 28px 32px;
    box-shadow: 0 18px 40px rgba(12,31,27,.10); }
  .q { font-size: 17px; color: #5B6A62; }
  .a { font-size: 22px; line-height: 1.5; font-family: Georgia, serif; margin-top: 10px; }
  .cite { color: #1E6B4A; font-weight: 700; font-size: 16px; }
  .rule { border-top: 3px solid #1A2420; margin: 18px 0 0; }
  .fn { margin-top: 12px; font-size: 15px; color: #5B6A62; }
  .fn b { color: #1E6B4A; }
</style></head><body>
  <div class="left">
    <div class="mark"><svg viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="rgba(242,246,243,.14)"/><g fill="none" stroke="#F2F6F3" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5a2 2 0 0 1 2-2h6.5a3.5 3.5 0 0 1 3.5 3.5v13a3 3 0 0 0-3-3H6a2 2 0 0 1-2-2z"/><path d="M28 8.5a2 2 0 0 0-2-2h-6.5A3.5 3.5 0 0 0 16 10v13a3 3 0 0 1 3-3h5a2 2 0 0 0 2-2z"/><path d="m18.5 21.5 2.5 2.5 4.5-4.5"/></g></svg></div>
    <div class="name">Dalora</div>
    <div class="desc">Respostas só dos documentos, com citação por trecho e página. Sem fonte, recusa.</div>
  </div>
  <div class="right">
    <div class="index">
      <div class="row"><span>Política de reembolso</span><span class="leader"></span><span class="page">p. 2</span></div>
      <div class="row"><span>Manual de garantia</span><span class="leader"></span><span class="page">p. 5</span></div>
    </div>
    <div class="sheet">
      <div class="q">Qual é o prazo de reembolso?</div>
      <div class="a">O reembolso pode ser pedido em até 30 dias corridos após a compra <span class="cite">[1]</span>.</div>
      <div class="rule"></div>
      <div class="fn"><b>[1]</b> Política de reembolso · página 2 · seção: Prazos</div>
    </div>
  </div>
</body></html>`;

const ogPage = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await ogPage.setContent(ogHtml);
await ogPage.screenshot({ path: "web/public/og.png" });
await ogPage.close();

// ícones PNG do favicon
const svg = readFileSync("web/public/favicon.svg", "utf8");
for (const size of [192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<!doctype html><style>body{margin:0}</style>${svg.replace("<svg ", `<svg width="${size}" height="${size}" `)}`);
  await page.screenshot({ path: `web/public/icon-${size}.png`, omitBackground: true });
  await page.close();
}
await browser.close();
process.stdout.write("og.png e icon-192/512.png gravados em web/public/.\n");

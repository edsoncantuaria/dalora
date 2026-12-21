import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:4181" },
  webServer: {
    command: "npm run build && rm -f /tmp/dalora-e2e.db* && PORT=4181 TALPA_DB=/tmp/dalora-e2e.db PIX_KEY=empresa@exemplo.com.br PIX_WEBHOOK_SECRET=segredo-e2e-pix node dist/main.js",
    url: "http://127.0.0.1:4181/api/health",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});

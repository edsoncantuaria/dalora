import { serve } from "@hono/node-server";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Db } from "./db.js";
import { createApp } from "./app.js";
import { aiEnvFrom, createAi } from "./ai.js";
import { createMailer } from "./mail.js";
import { paymentEnvFrom } from "./payments.js";

const port = Number(process.env.PORT ?? 4173);
const db = new Db(process.env.TALPA_DB ?? "data/talpa.db");
const staticDir = join(dirname(fileURLToPath(import.meta.url)), "..", "dist-web");
const app = createApp({
  db,
  mailer: createMailer(),
  ai: createAi(aiEnvFrom()),
  paymentEnv: paymentEnvFrom(),
  fetchFn: fetch,
  staticDir,
});
serve({ fetch: app.fetch, port }, (info) => {
  process.stdout.write(`Dalora ouvindo em http://localhost:${info.port}\n`);
});

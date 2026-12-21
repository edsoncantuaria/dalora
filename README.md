# Dalora

Company knowledge base that answers only from the documents. Manuals, policies and contracts (PDF, DOCX, TXT, Markdown) live in collections with minimum-role permissions, and every answer cites the exact passage and page in a citation footer on the reading page. When the documents hold no source, Dalora refuses clearly instead of inventing — zero citations, logged in the audit trail.

![Dalora landing](docs/assets/landing-1440.png)
![Cited answer with sources drawer](docs/assets/pergunta-1440.png)
![Documents](docs/assets/documentos-1440.png)
![Billing with receipt and balance](docs/assets/cobranca-1440.png)

## How it works

- **Ingestion:** real text extraction for PDF (FlateDecode streams), DOCX (`word/document.xml`), TXT and Markdown. Chunking keeps page and section on every passage (~900 characters with overlap).
- **Hybrid search:** local BM25 plus cosine similarity over embeddings stored in SQLite. With an OpenRouter key (`OPENROUTER_API_KEY`, `OPENROUTER_CHAT_MODEL`, `OPENROUTER_EMBEDDING_MODEL`), answers are generated only from the retrieved passages and must carry `[n]` citations — an answer without a valid citation is discarded and the passages are shown instead.
- **No AI key:** lexical search still works and shows the passages found, with a clear "generative answer unavailable" notice. Nothing is invented or simulated.
- **No source:** a clear refusal, zero citations, logged in the audit trail.
- **Lifecycle:** create, edit, reindex, archive (leaves search and answers), restore, delete with confirmation. Collections are created, edited and removed; members get roles.
- **Permissions:** collections have a minimum role (viewer/editor/admin/owner); lower roles never see those documents, including in search and cited answers.
- **Audit and export:** questions, refusals, ratings, uploads, edits, reindexing, archiving and billing are logged with author and date, exportable as CSV or JSON.
- **Billing:** Pix (EMV copy-and-paste code), Stripe and Mercado Pago checkout, partial payment (from R$ 1 to the plan price), 1–12 installments, receipt with paid amount and plan balance, pending-charge cancellation that keeps the paid record. Webhooks are signed and idempotent.
- **Account:** avatar, company logo and photo, email confirmation and password recovery over SMTP, interface in pt-BR, English and Spanish.

The landing shows a real proof of the answer cycle (question → cited answer → open passage → refusal without source); the example documents are fictional.

## Run

```bash
npm ci
npm run build
npm start          # http://localhost:4173
```

Configuration is by environment variable only — see `.env.example`:

| Variable | Purpose |
|---|---|
| `PORT`, `TALPA_DB`, `APP_URL`, `COOKIE_SECURE` | server, SQLite file, links, secure cookie on https |
| `OPENROUTER_API_KEY`, `OPENROUTER_CHAT_MODEL`, `OPENROUTER_EMBEDDING_MODEL` | generative answers and embeddings; without the key, lexical search only |
| `SMTP_*` | verification and recovery e-mail; without SMTP the failure is visible and honest |
| `PIX_KEY`, `PIX_CITY`, `PIX_WEBHOOK_SECRET` | Pix charge code and signed webhook |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe checkout and signed webhook |
| `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` | Mercado Pago preference and signed webhook |

Production notes: `COOKIE_SECURE=true` behind https, secrets only in the environment (never displayed, logged or committed), SQLite file on persistent storage with backup, `npm run seed-demo` only for demonstration bases (never as a production default).

## Verify

```bash
npm run check      # typecheck + lint
npm test           # unit tests: citation gate, refusal, extraction, permissions, billing, lifecycle, export
npm run evals      # retrieval top-3 and citation-faithfulness evals on a fictional corpus
npm run test:e2e   # Playwright: full journey with created data at 390/768/1366/1440
npm run screenshots
node scripts/brand.mjs   # og.png and icons from the identity
```

Stack: React + TypeScript (Vite), Hono on Node, `node:sqlite`, fonts Noto Serif/Noto Sans/Noto Sans Mono embedded via @fontsource, icons from Lucide. No CDN at runtime. Example documents in `examples/` and the eval corpus are fictional.

License: MIT.

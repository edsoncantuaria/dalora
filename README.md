# Talpa

I ask my company's documents and get an answer with the source beside it. Talpa is a company knowledge base: I upload manuals, policies and contracts (PDF, DOCX, TXT, Markdown), organize them in collections with role permissions, and every answer cites the exact passage and page in numbered margin notes. When my documents hold no source, Talpa refuses clearly instead of inventing.

![Talpa landing](docs/assets/landing-1440.png)
![Cited answer with margin notes](docs/assets/pergunta-1440.png)
![Documents](docs/assets/documentos-1440.png)

## How it works

- **Ingestion:** real text extraction for PDF (FlateDecode streams), DOCX (`word/document.xml`), TXT and Markdown. Chunking keeps page and section on every passage (~900 characters with overlap).
- **Hybrid search:** local BM25 plus cosine similarity over embeddings stored in SQLite. With an OpenRouter key (`OPENROUTER_API_KEY`, `OPENROUTER_CHAT_MODEL`, `OPENROUTER_EMBEDDING_MODEL`), answers are generated only from the retrieved passages and must carry `[n]` citations — an answer without a valid citation is discarded.
- **No AI key:** lexical search still works and shows the passages found, with a clear "generative answer unavailable" notice. Nothing is invented.
- **No source:** a clear refusal, zero citations, logged in the audit trail.
- Clicking a citation opens the exact passage. I rate each answer useful or not; questions, ratings, uploads and reindexing land in the audit log.
- Collections have a minimum role (viewer/editor/admin/owner); lower roles never see those documents, including in search.
- Company logo/photo and my avatar in registration, custom modal/select/file components, UI in pt-BR, English and Spanish.

## Run

```bash
npm ci
npm run build
npm start          # http://localhost:4173
```

Configuration is by environment variable only — see `.env.example`: OpenRouter (chat + embeddings), SMTP for account e-mail (verification and password recovery; without SMTP, recovery fails visibly), Pix/Stripe/Mercado Pago for plans (1–12 installments, partial payment allowed, signed webhooks).

## Verify

```bash
npm run check      # typecheck + lint
npm test           # 18 tests: citation, refusal, extraction, permissions, billing
npm run evals      # retrieval top-3 and citation-faithfulness evals on a fictional corpus
npm run test:e2e   # Playwright: full flow at 390/768/1366/1440
npm run screenshots
```

Stack: React + TypeScript (Vite), Hono on Node, `node:sqlite`. Example documents in `examples/` and the eval corpus are fictional.

License: MIT.

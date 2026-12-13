# Decisions

- **Citations are a hard gate, not a prompt hope.** A generated answer without a valid `[n]` reference to the delivered passages is discarded and the user sees the passages instead.
- **Refusal over invention.** No retrieved passage above the signal threshold means a clear refusal with zero citations.
- **Lexical mode is a real mode.** Without an AI key the product still searches (BM25) and shows passages; it never fabricates a generative answer.
- **Embeddings stay local.** Vectors live in `node:sqlite` next to the chunks; cosine runs in process. OpenRouter supplies embeddings/chat by environment variable; tests use doubles.
- **Extraction is implemented, not stubbed.** PDF FlateDecode streams (Tj/TJ) and DOCX `word/document.xml` are parsed directly; scanned PDFs fail with a clear OCR message.
- **Permissions filter before retrieval.** Collection minimum role is applied to chunks before search, so hidden documents cannot leak through citations.
- **Identity:** citation margin with numbered notes is the form — landing, main screen and mobile; deep plum field (#42103A, hue ~300), dense neutral app, contained rose accent, Plus Jakarta Sans.

# Decisions

- **Citations are a hard gate, not a prompt hope.** A generated answer without a valid `[n]` reference to the delivered passages is discarded and the user sees the passages instead.
- **Refusal over invention.** No retrieved passage above the signal threshold means a clear refusal with zero citations.
- **Lexical mode is a real mode.** Without an AI key the product still searches (BM25) and shows passages; it never fabricates a generative answer.
- **Embeddings stay local.** Vectors live in `node:sqlite` next to the chunks; cosine runs in process. OpenRouter supplies embeddings/chat by environment variable; tests use doubles.
- **Extraction is implemented, not stubbed.** PDF FlateDecode streams (Tj/TJ) and DOCX `word/document.xml` are parsed directly; scanned PDFs fail with a clear OCR message.
- **Permissions filter before retrieval.** Collection minimum role is applied to chunks before search, so hidden documents cannot leak through citations.
- **Identity: the reading room.** The work field is a cold paper gray (#E9EBE8) with a pure reading page (#FCFDFC); navigation ink is deep tinta-verde (#122E28) only where it navigates; the accent is contained verde-tinta (#1E6B4A, AA) for action, focus and the active citation. Noto Serif carries the answer, citations and reading titles; Noto Sans is the UI voice; Noto Sans Mono (tabular) marks page, section and score. Radius stays at 6px maximum, no decorative shadows, icons only from Lucide.
- **Citations render as a footnote block, not a margin.** The previous numbered margin with a vertical rule is retired: the answer page settles a citation footer under a horizontal rule, and the cited passage opens in the right-hand sources drawer with an underline that grows — the signature motion.
- **Archive is the reversible side of delete.** Archiving keeps the document out of retrieval (ask joins filter `status = 'indexed'`) while keeping restore one click away; delete stays destructive with an explicit confirmation.
- **Indexing is synchronous.** Uploads and edits extract, chunk and index inside the request; there is no async job to cancel, so "reprocess" is reindex and archiving is the cancellation of visibility. Recorded as a domain decision, not a missing feature.
- **Multi-company users switch context.** A user who owns a personal company and is a member of another picks the company in the avatar menu (`POST /api/auth/company`); login keeps the most privileged membership.
- **User data leaves on demand.** Questions, documents and the admin audit export as CSV/JSON with the company filter and role rules applied server-side.
- **Charges cancel without erasing history.** A pending charge becomes `canceled` keeping `paid_cents`; a paid charge refuses cancellation because the receipt is the record. Plan balance = plan price − paid charges for that plan.

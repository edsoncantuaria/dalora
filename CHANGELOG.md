# Changelog

## 1.1.0 — 2026-12-21

- Reading-room identity: tinta-verde rail with the collection index, cold paper-gray work field, pure reading page, contained verde-tinta accent (AA); Noto Serif for the answer and citations, Noto Sans for the UI, Noto Sans Mono for page/section metadata; radius ≤ 6px; Lucide icons throughout.
- Citation footer replaces the numbered margin: the answer settles a footnote block under a rule, citations open the exact passage in the right-hand sources drawer (bottom-sheet on mobile).
- Landing rebuilt around the real answer cycle as the only protagonist: question → cited answer → open passage → refusal without source, with an index of the example documents and honest lexical-mode notice.
- Document lifecycle: edit (replace content and reindex), archive/restore with undo on the toast, delete with confirmation; archived documents leave search and answers.
- Collections edit (name, description, minimum role); members and roles unchanged.
- Company context switch for users with several memberships; audit for every action above.
- Billing panel of its own: Pix/Stripe/Mercado Pago charges, partial payment, 1–12 installments, receipt with paid amount and plan balance, pending-charge cancellation that keeps the paid record.
- Data export: questions, documents and admin audit as CSV/JSON, filtered by role and company server-side.
- Keyboard shortcuts: Ctrl/Cmd+Enter asks, "/" focuses the document search.
- Brand assets: favicon, og image and manifest generated from the product identity.

## 1.0.0 — 2026-12-12

- Company knowledge base with cited answers: PDF/DOCX/TXT/Markdown ingestion, chunking with page and section, hybrid BM25 + local vector search.
- Generative answers only from retrieved passages with validated `[n]` citations; clear refusal with no source; lexical mode with a clear notice when no AI key is configured.
- Collections with role permissions, members, audit trail, useful/not-useful ratings, reindexing.
- Account with e-mail verification and password recovery via SMTP, company logo/photo and user avatar.
- Plans with Pix, Stripe and Mercado Pago: 1–12 installments, partial payment, signed webhooks.
- UI in pt-BR, English and Spanish; retrieval and faithfulness evals.

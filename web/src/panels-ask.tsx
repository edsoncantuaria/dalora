import { useState } from "react";
import { api, type AskResult, type Citation, type Collection } from "./api.js";
import type { Locale, Strings } from "./i18n.js";
import { Info, Modal, UiSelect } from "./components.js";

function AnswerText({ result, onCite }: { result: AskResult; onCite: (c: Citation) => void }) {
  if (!result.answer) return null;
  const parts = result.answer.split(/(\[\d+\])/g);
  return (
    <p className="answer-text">
      {parts.map((part, i) => {
        const match = /^\[(\d+)\]$/.exec(part);
        if (!match) return <span key={i}>{part}</span>;
        const citation = result.citations.find((c) => c.n === Number(match[1]));
        if (!citation) return <span key={i}>{part}</span>;
        return (
          <button key={i} type="button" className="cite-ref"
            aria-label={`${citation.documentTitle}, ${citation.page}`}
            onClick={() => onCite(citation)}>[{citation.n}]</button>
        );
      })}
    </p>
  );
}

export function AskPanel({ t, locale, collections, onAsked }: {
  t: Strings; locale: Locale; collections: Collection[]; onAsked: () => void;
}) {
  const [question, setQuestion] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const [result, setResult] = useState<AskResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [openCitation, setOpenCitation] = useState<Citation | null>(null);
  const [rated, setRated] = useState(false);

  async function ask() {
    setBusy(true); setError(""); setRated(false);
    try {
      const data = await api<AskResult>("/api/ask", {
        method: "POST",
        body: JSON.stringify({ question, collectionId: collectionId || null, locale }),
      });
      setResult(data);
      onAsked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo falhou.");
    } finally { setBusy(false); }
  }
  async function rate(rating: 1 | -1) {
    if (!result) return;
    try {
      await api(`/api/questions/${result.id}/rating`, { method: "POST", body: JSON.stringify({ rating }) });
      setRated(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Algo falhou."); }
  }

  return (
    <section className="ask-layout">
      <div className="doc-column">
        <h1>{t.askTitle} <Info text={t.infoAsk} label={t.ask} /></h1>
        <label className="field-label" htmlFor="question">{t.ask}</label>
        <textarea id="question" className="question-input" rows={3} value={question}
          placeholder={t.askPlaceholder} onChange={(e) => setQuestion(e.target.value)} />
        <div className="ask-row">
          <UiSelect label={t.collections} value={collectionId}
            options={[{ value: "", label: t.allCollections },
              ...collections.map((c) => ({ value: c.id, label: c.name }))]}
            onChange={setCollectionId} />
          <button type="button" className="primary-btn" disabled={busy || question.trim().length < 3}
            onClick={() => void ask()}>
            {busy ? t.searching : t.askButton}
          </button>
        </div>
        {error && <p className="alert alert-error" role="alert">✕ {error}</p>}
        {result && (
          <article className="answer-sheet">
            <p className={`badge badge-${result.status}`}>
              {result.status === "answered" ? `✓ ${t.answeredBadge}`
                : result.status === "lexical" ? `◐ ${t.lexicalBadge}` : `⊘ ${t.refusedBadge}`}
            </p>
            <h2>{t.answerTitle}</h2>
            {result.message && <p className="alert alert-warn" role="status">⚠ {result.message}</p>}
            <AnswerText result={result} onCite={setOpenCitation} />
            {result.status === "lexical" && (
              <ol className="lexical-list">
                {result.citations.map((c) => (
                  <li key={c.chunkId}>
                    <button type="button" className="cite-ref" onClick={() => setOpenCitation(c)}>[{c.n}]</button>{" "}
                    {c.excerpt.slice(0, 280)}{c.excerpt.length > 280 ? "…" : ""}
                  </li>
                ))}
              </ol>
            )}
            <div className="rating-row">
              {rated ? <span className="muted">✓ {t.thanks}</span> : (
                <>
                  <button type="button" className="secondary-btn" onClick={() => void rate(1)}>✓ {t.useful}</button>
                  <button type="button" className="secondary-btn" onClick={() => void rate(-1)}>✕ {t.notUseful}</button>
                </>
              )}
            </div>
          </article>
        )}
      </div>
      <aside className="margin-column" aria-label={t.marginTitle}>
        <h2>{t.marginTitle}</h2>
        <p className="muted">{t.marginHint}</p>
        {result && result.citations.length > 0 ? (
          <ol className="margin-notes">
            {result.citations.map((c) => (
              <li key={c.chunkId} className="margin-note">
                <button type="button" className="note-btn" onClick={() => setOpenCitation(c)}>
                  <span className="note-n">[{c.n}]</span>
                  <span className="note-doc">{c.documentTitle}</span>
                  <span className="note-meta">
                    {t.page} {c.page}{c.section ? ` · ${t.section}: ${c.section}` : ""} · {t.score} {c.score.toFixed(2)}
                  </span>
                  <span className="note-excerpt">{c.excerpt.slice(0, 180)}{c.excerpt.length > 180 ? "…" : ""}</span>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="margin-empty">[1] —</p>
        )}
      </aside>
      {openCitation && (
        <Modal title={`${t.excerptTitle} [${openCitation.n}]`} onClose={() => setOpenCitation(null)}>
          <p className="note-meta">
            {openCitation.documentTitle} · {t.page} {openCitation.page}
            {openCitation.section ? ` · ${t.section}: ${openCitation.section}` : ""}
          </p>
          <blockquote className="excerpt-full">{openCitation.excerpt}</blockquote>
          <button type="button" className="primary-btn" onClick={() => setOpenCitation(null)}>{t.close}</button>
        </Modal>
      )}
    </section>
  );
}

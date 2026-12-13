import { useState } from "react";
import { api, sanitizeUiError, type AskResult, type Citation, type Collection } from "./api.js";
import type { Locale, Strings } from "./i18n.js";
import { Drawer, Info, UiSelect, type ToastData } from "./components.js";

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

export function AskPanel({
  t, locale, collections, docsCount, canEdit, onAsked, onGoDocuments, onToast,
}: {
  t: Strings; locale: Locale; collections: Collection[]; docsCount: number; canEdit: boolean;
  onAsked: () => void; onGoDocuments: () => void; onToast: (toast: Omit<ToastData, "id">) => void;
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
      setError(err instanceof Error ? sanitizeUiError(err.message) : "Algo falhou.");
    } finally { setBusy(false); }
  }
  async function rate(rating: 1 | -1) {
    if (!result) return;
    try {
      await api(`/api/questions/${result.id}/rating`, { method: "POST", body: JSON.stringify({ rating }) });
      setRated(true);
      onToast({ message: t.thanks, tone: "ok" });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : "Algo falhou."); }
  }

  const noticeText = result
    ? result.status === "lexical"
      ? t.lexicalNotice
      : result.message ? sanitizeUiError(result.message) : ""
    : "";

  return (
    <section className="ask-workspace">
      <div className="page-head">
        <h1>{t.askTitle} <Info text={t.infoAsk} label={t.ask} /></h1>
      </div>
      {docsCount === 0 && (
        <div className="exception-banner" role="status">
          <p>{t.emptyBaseNotice}</p>
          {canEdit && (
            <button type="button" className="secondary-btn" onClick={onGoDocuments}>
              {t.uploadCta}
            </button>
          )}
        </div>
      )}
      <label className="field-label" htmlFor="question">{t.ask}</label>
      <textarea id="question" className="question-input" rows={3} value={question}
        placeholder={t.askPlaceholder} onChange={(e) => setQuestion(e.target.value)} />
      <div className="ask-row">
        {collections.length > 0 && (
          <UiSelect label={t.collections} value={collectionId}
            options={[{ value: "", label: t.allCollections },
              ...collections.map((c) => ({ value: c.id, label: c.name }))]}
            onChange={setCollectionId} />
        )}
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
          {noticeText && <p className="alert alert-warn" role="status">⚠ {noticeText}</p>}
          <AnswerText result={result} onCite={setOpenCitation} />
          {result.citations.length > 0 && (
            <div className="footnote-block" aria-label={t.marginTitle}>
              <h3 className="footnote-heading">{t.marginTitle}</h3>
              <ol className="footnote-list">
                {result.citations.map((c) => (
                  <li key={c.chunkId} className="footnote-item">
                    <button type="button" className="footnote-btn" onClick={() => setOpenCitation(c)}>
                      <span className="footnote-row">
                        <span className="note-n">[{c.n}]</span>
                        <span className="note-doc">{c.documentTitle}</span>
                        <span className="note-meta">
                          {t.page} {c.page}{c.section ? ` · ${t.section}: ${c.section}` : ""}
                        </span>
                        <span className="footnote-cta">{t.openExcerpt}</span>
                      </span>
                      {result.status === "lexical" && (
                        <span className="footnote-excerpt">
                          {c.excerpt.slice(0, 220)}{c.excerpt.length > 220 ? "…" : ""}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ol>
            </div>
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
      {openCitation && (
        <Drawer
          title={`${t.excerptTitle} [${openCitation.n}]`}
          subtitle={`${openCitation.documentTitle} · ${t.page} ${openCitation.page}${openCitation.section ? ` · ${t.section}: ${openCitation.section}` : ""} · ${t.score} ${openCitation.score.toFixed(2)}`}
          closeLabel={t.close}
          onClose={() => setOpenCitation(null)}>
          <blockquote className="excerpt-full">{openCitation.excerpt}</blockquote>
          <button type="button" className="secondary-btn" onClick={() => setOpenCitation(null)}>{t.close}</button>
        </Drawer>
      )}
    </section>
  );
}

import { useEffect, useState } from "react";
import { api, sanitizeUiError, type AskResult, type Citation, type Collection } from "./api.js";
import type { Strings } from "./i18n.js";
import { Drawer, Info, Segmented, UiSelect, type ToastData } from "./components.js";

function AnswerText({ result, onCite, activeN }: {
  result: AskResult; onCite: (c: Citation) => void; activeN: number | null;
}) {
  if (!result.answer) return null;
  const parts = result.answer.split(/(\[\d+\])/g);
  return (
    <p className="answer-text serif">
      {parts.map((part, i) => {
        const match = /^\[(\d+)\]$/.exec(part);
        if (!match) return <span key={i}>{part}</span>;
        const citation = result.citations.find((c) => c.n === Number(match[1]));
        if (!citation) return <span key={i}>{part}</span>;
        return (
          <button key={i} type="button"
            className={activeN === citation.n ? "cite-ref active" : "cite-ref"}
            aria-label={`${citation.documentTitle}, ${citation.page}`}
            onClick={() => onCite(citation)}>[{citation.n}]</button>
        );
      })}
    </p>
  );
}

function SourcesList({ result, t, active, onPick }: {
  result: AskResult; t: Strings; active: number | null; onPick: (c: Citation) => void;
}) {
  if (result.citations.length === 0) return <p className="muted">{t.sourcesEmpty}</p>;
  return (
    <ol className="sources-list">
      {result.citations.map((c) => {
        const isActive = active === c.n;
        return (
          <li key={c.chunkId}>
            <button type="button" className={isActive ? "source-card active" : "source-card"}
              onClick={() => onPick(c)}>
              <span className="source-head">
                <span className="note-n">[{c.n}]</span>
                <span className="note-doc">{c.documentTitle}</span>
              </span>
              <span className="note-meta mono">
                {t.page} {c.page}{c.section ? ` · ${t.section}: ${c.section}` : ""} · {t.score} {c.score.toFixed(2)}
              </span>
              {isActive && <blockquote className="excerpt-full serif">{c.excerpt}</blockquote>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function AskPanel({
  t, collections, docsCount, canEdit, onAsked, onGoDocuments, onToast,
}: {
  t: Strings; collections: Collection[]; docsCount: number; canEdit: boolean;
  onAsked: () => void; onGoDocuments: () => void; onToast: (toast: Omit<ToastData, "id">) => void;
}) {
  const [question, setQuestion] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const [result, setResult] = useState<AskResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [activeN, setActiveN] = useState<number | null>(null);
  const [rated, setRated] = useState<1 | -1 | null>(null);
  const [sourcesOpenMobile, setSourcesOpenMobile] = useState(false);

  async function ask() {
    if (question.trim().length < 3) return;
    setBusy(true); setError(""); setActiveN(null); setRated(null);
    try {
      const data = await api<AskResult>("/api/ask", {
        method: "POST",
        body: JSON.stringify({ question, collectionId: collectionId || null, locale: document.documentElement.lang || "pt-BR" }),
      });
      setResult(data);
      setActiveN(data.citations[0]?.n ?? null);
      onAsked();
    } catch (err) {
      setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed);
    } finally { setBusy(false); }
  }
  async function rate(rating: 1 | -1) {
    if (!result) return;
    try {
      await api(`/api/questions/${result.id}/rating`, { method: "POST", body: JSON.stringify({ rating }) });
      setRated(rating);
      onToast({ message: t.thanks, tone: "ok" });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed); }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); void ask(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const noticeText = result
    ? result.status === "lexical" ? t.lexicalNotice
      : result.message ? sanitizeUiError(result.message) : ""
    : "";
  const citationsCount = result?.citations.length ?? 0;
  const pick = (c: Citation) => setActiveN((n) => (n === c.n ? null : c.n));

  const sourcesPanel = (
    <div className="sources-panel" aria-label={t.sourcesTitle}>
      <div className="sources-head">
        <h2>{t.sourcesTitle}</h2>
        <span className="badge mono">{citationsCount} {t.sourcesCount}</span>
      </div>
      {result
        ? <SourcesList result={result} t={t} active={activeN} onPick={pick} />
        : <p className="muted">{t.sourcesEmpty}</p>}
    </div>
  );

  return (
    <section className="ask-layout">
      <div className="reading-column">
        <div className="page-head">
          <h1>{t.askTitle} <Info text={t.infoAsk} label={t.ask} /></h1>
          <span className="muted mono">{t.ctrlHint}</span>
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
        {error && <p className="alert alert-error" role="alert">{error}</p>}
        {result && (
          <article className={`reading-page ${result.status === "refused" ? "refused" : ""}`}>
            <div className="page-topline">
              <p className={`badge badge-${result.status}`}>
                {result.status === "answered" ? t.answeredBadge
                  : result.status === "lexical" ? t.lexicalBadge : t.refusalBadge}
              </p>
              {citationsCount > 0 && (
                <button type="button" className="secondary-btn sources-toggle"
                  onClick={() => setSourcesOpenMobile(true)}>
                  {t.sourcesTitle} ({citationsCount})
                </button>
              )}
            </div>
            <h2 className="reading-title serif">{t.answerTitle}</h2>
            {noticeText && <p className="alert alert-warn" role="status">{noticeText}</p>}
            {result.status === "refused"
              ? <p className="answer-text serif refusal-text">{result.answer}</p>
              : <AnswerText result={result} onCite={pick} activeN={activeN} />}
            {citationsCount > 0 && (
              <div className="footnote-block">
                <p className="footnote-heading">{t.sourcesTitle}</p>
                <ol className="footnote-list">
                  {result.citations.map((c) => (
                    <li key={c.chunkId} className="footnote-item">
                      <button type="button" className={activeN === c.n ? "footnote-btn active" : "footnote-btn"}
                        onClick={() => pick(c)}>
                        <span className="footnote-row">
                          <span className="note-n">[{c.n}]</span>
                          <span className="note-doc">{c.documentTitle}</span>
                          <span className="note-meta mono">
                            {t.page} {c.page}{c.section ? ` · ${t.section}: ${c.section}` : ""}
                          </span>
                          <span className="footnote-cta">{t.openExcerpt}</span>
                        </span>
                        {result.status === "lexical" && activeN === c.n && (
                          <span className="footnote-excerpt serif">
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
              <span className="field-label">{t.ratingLabel}</span>
              {rated
                ? <p className="muted">{rated === 1 ? `✓ ${t.thanks}` : `✕ ${t.thanks}`}</p>
                : (
                  <Segmented label={t.ratingLabel} value=""
                    options={[{ value: "1", label: t.useful }, { value: "-1", label: t.notUseful }]}
                    onChange={(v) => void rate(Number(v) as 1 | -1)} />
                )}
            </div>
          </article>
        )}
      </div>
      <aside className="sources-aside">{sourcesPanel}</aside>
      {sourcesOpenMobile && result && (
        <Drawer title={t.sourcesTitle} closeLabel={t.close} onClose={() => setSourcesOpenMobile(false)}>
          <SourcesList result={result} t={t} active={activeN} onPick={pick} />
        </Drawer>
      )}
    </section>
  );
}

import { useState } from "react";
import type { Strings } from "./i18n.js";
import { BrandMark, StateChevron } from "./components.js";

/** Landing: campo claro de trabalho, faixa de tinta-verde e prova de interface real como protagonista. */
export function Landing({ t, langSelect, onLogin, onRegister }: {
  t: Strings; langSelect: React.ReactNode; onLogin: () => void; onRegister: () => void;
}) {
  const [question, setQuestion] = useState<"reembolso" | "garantia" | "sem-fonte">("reembolso");
  const [openExcerpt, setOpenExcerpt] = useState<"reembolso" | "garantia" | null>("reembolso");
  const [faqOpen, setFaqOpen] = useState<number | null>(0);

  const answered = question !== "sem-fonte";
  const answer = question === "reembolso" ? t.aReembolso : t.aGarantia;
  const docKey = question === "reembolso" ? "reembolso" : "garantia";
  const docTitle = question === "reembolso" ? t.docReembolso : t.docGarantia;
  const docPage = question === "reembolso" ? 2 : 5;
  const docSection = question === "reembolso" ? "Prazos" : "Cobertura";
  const excerpt = question === "reembolso"
    ? "O reembolso pode ser pedido em até 30 dias corridos após a compra, pelo mesmo meio de pagamento. Produtos personalizados ficam fora da política, salvo defeito de fabricação comprovado."
    : "A garantia cobre defeitos de fabricação por 12 meses a partir da entrega, sem custo de peças. O chamado abre com a nota fiscal e fotos do defeito.";

  const indexRows = [
    { key: "reembolso", title: t.docReembolso, page: 2, active: question === "reembolso" },
    { key: "garantia", title: t.docGarantia, page: 5, active: question === "garantia" },
  ];

  const faqs = [
    { q: t.faq1Q, a: t.faq1A }, { q: t.faq2Q, a: t.faq2A },
    { q: t.faq3Q, a: t.faq3A }, { q: t.faq4Q, a: t.faq4A },
  ];

  return (
    <div className="landing">
      <header className="landing-head">
        <span className="brand"><BrandMark /> Dalora</span>
        <div className="landing-actions">
          {langSelect}
          <button type="button" className="ghost-btn" onClick={onLogin}>{t.enter}</button>
        </div>
      </header>
      <main className="landing-main">
        <section className="hero">
          <p className="hero-kicker">{t.proofTitle}</p>
          <h1>{t.tagline}</h1>
          <p className="hero-sub">{t.heroSub}</p>
          <div className="hero-cta">
            <button type="button" className="primary-btn big" onClick={onRegister}>{t.createAccount}</button>
            <span className="hero-hint">{t.footer}</span>
          </div>
        </section>

        <section className="proof" aria-label={t.proofTitle}>
          <aside className="proof-index" aria-label={t.indexLabel}>
            <p className="proof-index-title">{t.indexLabel}</p>
            <ul className="index-list">
              {indexRows.map((row) => (
                <li key={row.key}>
                  <button type="button"
                    className={row.active ? "index-row active" : "index-row"}
                    onClick={() => { setQuestion(row.key as "reembolso" | "garantia"); setOpenExcerpt(null); }}>
                    <span className="index-title">{row.title}</span>
                    <span className="index-leader" aria-hidden="true" />
                    <span className="index-page">p. {row.page}</span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
          <div className="proof-page">
            <div className="proof-questions" role="group" aria-label={t.proofTitle}>
              {([
                ["reembolso", t.qReembolso], ["garantia", t.qGarantia], ["sem-fonte", t.qSemFonte],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={question === key}
                  className={question === key ? "demo-chip active" : "demo-chip"}
                  onClick={() => { setQuestion(key); setOpenExcerpt(null); }}>{label}</button>
              ))}
            </div>
            {answered ? (
              <article className="proof-answer" key={question}>
                <p className="answer-text serif">
                  {answer}
                  <button type="button" className={openExcerpt === docKey ? "cite-ref active" : "cite-ref"}
                    aria-label={`${docTitle}, ${t.page} ${docPage}`}
                    onClick={() => setOpenExcerpt(openExcerpt === docKey ? null : docKey)}>[1]</button>.
                </p>
                {openExcerpt === docKey && (
                  <figure className="proof-excerpt" key={`exc-${question}`}>
                    <blockquote className="excerpt-full serif">{excerpt}</blockquote>
                    <figcaption className="note-meta mono">
                      {docTitle} · {t.page} {docPage} · {t.section}: {docSection} · {t.score} 0.92
                    </figcaption>
                  </figure>
                )}
                <div className="footnote-block">
                  <p className="footnote-heading">{t.sourcesTitle}</p>
                  <ol className="footnote-list">
                    <li className="footnote-item">
                      <button type="button" className="footnote-btn" onClick={() => setOpenExcerpt(docKey)}>
                        <span className="footnote-row">
                          <span className="note-n">[1]</span>
                          <span className="note-doc">{docTitle}</span>
                          <span className="note-meta mono">{t.page} {docPage} · {t.section}: {docSection}</span>
                          <span className="footnote-cta">{t.openExcerpt}</span>
                        </span>
                      </button>
                    </li>
                  </ol>
                </div>
              </article>
            ) : (
              <article className="proof-refusal" key={question}>
                <p className="answer-text serif">{t.refusalProof}</p>
                <p className="footnote-heading">{t.sourcesTitle}: 0</p>
              </article>
            )}
          </div>
        </section>
        <p className="proof-note">{t.proofNote}</p>

        <section className="landing-section">
          <h2>{t.howTitle}</h2>
          <ol className="how-list">
            <li>{t.how1}</li>
            <li>{t.how2}</li>
            <li>{t.how3}</li>
          </ol>
        </section>
        <section className="landing-section">
          <h2>{t.refusalTitle}</h2>
          <p className="landing-text">{t.refusalBody}</p>
        </section>
        <section className="landing-section">
          <h2>{t.priceTitle}</h2>
          <p className="price-line">{t.starter}</p>
          <p className="price-line">{t.pro}</p>
        </section>
        <section className="landing-section">
          <h2>{t.faqTitle}</h2>
          <ul className="faq-list">
            {faqs.map((item, i) => (
              <li key={item.q} className="faq-item">
                <button type="button" className="faq-q" aria-expanded={faqOpen === i}
                  onClick={() => setFaqOpen(faqOpen === i ? null : i)}>
                  {item.q}
                  <StateChevron open={faqOpen === i} />
                </button>
                {faqOpen === i && <p className="faq-a">{item.a}</p>}
              </li>
            ))}
          </ul>
        </section>
      </main>
      <footer className="landing-foot">
        <span className="brand"><BrandMark /> Dalora</span>
        <p>{t.footer}</p>
      </footer>
    </div>
  );
}

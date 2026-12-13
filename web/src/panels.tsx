import { useCallback, useEffect, useMemo, useState } from "react";
import {
  api, fileToBase64, money, sanitizeUiError, type AuditRow, type Citation, type Collection, type Company,
  type DocRow, type Member, type QuestionRow, type Subscription, type User,
} from "./api.js";
import type { Locale, Strings } from "./i18n.js";
import {
  ActionMenu, Avatar, Drawer, FileField, Icon, Info, Modal, PhotoField, UiSelect, type ToastData,
} from "./components.js";

const ROLE_KEYS = ["viewer", "editor", "admin", "owner"] as const;

export function DocumentsPanel({
  t, collections, canEdit, refreshKey, onChanged, onGoAsk, onToast,
}: {
  t: Strings; collections: Collection[]; canEdit: boolean; refreshKey: number;
  onChanged: () => void; onGoAsk: () => void; onToast: (toast: Omit<ToastData, "id">) => void;
}) {
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [query, setQuery] = useState("");
  const [filterCollection, setFilterCollection] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [collectionId, setCollectionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const data = await api<{ documents: DocRow[] }>("/api/documents");
    setDocs(data.documents);
  }, []);
  useEffect(() => { void load().catch(() => undefined); }, [load, refreshKey]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs.filter((d) => {
      if (filterCollection && d.collectionId !== filterCollection) return false;
      if (!q) return true;
      return d.title.toLowerCase().includes(q) || d.filename.toLowerCase().includes(q);
    });
  }, [docs, query, filterCollection]);

  async function upload() {
    if (!file) return;
    setError(""); setBusy(true);
    try {
      const contentBase64 = await fileToBase64(file);
      const data = await api<{ document: { chunks: number; pages: number } }>("/api/documents", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim() || file.name.replace(/\.[^.]+$/, ""),
          filename: file.name, collectionId: collectionId || null, contentBase64,
        }),
      });
      setTitle(""); setFile(null); setCollectionId(""); setUploadOpen(false);
      await load(); onChanged();
      onToast({
        message: `${t.docIndexed}: ${data.document.chunks} ${t.chunks} · ${data.document.pages} ${t.pages}`,
        tone: "ok",
        actionLabel: t.askNow,
        onAction: onGoAsk,
      });
    } catch (err) {
      setError(err instanceof Error ? sanitizeUiError(err.message) : "Algo falhou.");
    } finally { setBusy(false); }
  }
  async function act(path: string, method: string, toastMessage: string) {
    setError("");
    try {
      await api(path, { method });
      await load(); onChanged();
      onToast({ message: toastMessage, tone: "ok" });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : "Algo falhou."); }
  }

  return (
    <section>
      <div className="page-head">
        <h1>{t.documents}</h1>
        {canEdit && docs.length > 0 && (
          <button type="button" className="primary-btn" onClick={() => { setError(""); setUploadOpen(true); }}>
            {t.uploadCta}
          </button>
        )}
      </div>
      {error && !uploadOpen && <p className="alert alert-error" role="alert">✕ {error}</p>}
      {docs.length === 0 ? (
        <div className="empty-state">
          <p>{t.emptyDocs}</p>
          {canEdit && (
            <button type="button" className="primary-btn" onClick={() => { setError(""); setUploadOpen(true); }}>
              {t.uploadCta}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="toolbar">
            <div className="search-wrap">
              <Icon name="search" />
              <input className="search-input" type="search" value={query} aria-label={t.searchDocs}
                placeholder={t.searchDocs} onChange={(e) => setQuery(e.target.value)} />
            </div>
            {collections.length > 0 && (
              <div className="chip-row" role="group" aria-label={t.collections}>
                <button type="button" className={filterCollection === "" ? "chip active" : "chip"}
                  onClick={() => setFilterCollection("")}>{t.allCollections}</button>
                {collections.map((c) => (
                  <button key={c.id} type="button"
                    className={filterCollection === c.id ? "chip active" : "chip"}
                    onClick={() => setFilterCollection(c.id)}>
                    {c.name} <span className="num">({c.documents})</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <table className="data-table">
            <thead><tr><th>{t.docTitle}</th><th>{t.pages}</th><th>{t.chunks}</th><th>{t.status}</th><th /></tr></thead>
            <tbody>
              {filtered.map((d) => (
                <tr key={d.id}>
                  <td><strong>{d.title}</strong><span className="muted block">{d.filename}</span></td>
                  <td className="num">{d.pages}</td>
                  <td className="num">{d.chunks}</td>
                  <td>{d.status === "indexed" ? "✓" : d.status}</td>
                  <td className="row-actions">
                    {canEdit && (
                      <ActionMenu label={`${t.moreActions}: ${d.title}`} items={[
                        { label: t.reindex, onClick: () => void act(`/api/documents/${d.id}/reindex`, "POST", t.docReindexed) },
                        { label: t.remove, danger: true, onClick: () => setConfirmId(d.id) },
                      ]} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {uploadOpen && (
        <Modal title={t.uploadTitle} closeLabel={t.close} onClose={() => setUploadOpen(false)}>
          {error && <p className="alert alert-error" role="alert">✕ {error}</p>}
          <label className="field-label" htmlFor="doc-title">{t.docTitle}</label>
          <input id="doc-title" className="text-input" value={title}
            onChange={(e) => setTitle(e.target.value)} />
          <FileField label={t.chooseFile} file={file} onChange={setFile} />
          {collections.length > 0 && (
            <>
              <span className="field-label">{t.collections}</span>
              <UiSelect label={t.collections} value={collectionId}
                options={[{ value: "", label: t.allCollections },
                  ...collections.map((c) => ({ value: c.id, label: c.name }))]}
                onChange={setCollectionId} />
            </>
          )}
          <div className="modal-actions">
            <button type="button" className="primary-btn" disabled={!file || busy} onClick={() => void upload()}>
              {t.uploadButton}
            </button>
            <button type="button" className="secondary-btn" onClick={() => setUploadOpen(false)}>{t.cancel}</button>
          </div>
        </Modal>
      )}
      {confirmId && (
        <Modal title={t.confirmRemove} closeLabel={t.close} onClose={() => setConfirmId(null)}>
          <div className="modal-actions">
            <button type="button" className="primary-btn danger-btn"
              onClick={() => {
                const id = confirmId;
                setConfirmId(null);
                void act(`/api/documents/${id}`, "DELETE", t.docRemoved);
              }}>
              {t.remove}
            </button>
            <button type="button" className="secondary-btn" onClick={() => setConfirmId(null)}>{t.cancel}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

export function CollectionsPanel({
  t, collections, role, onChanged, onToast,
}: {
  t: Strings; collections: Collection[]; role: string;
  onChanged: () => void; onToast: (toast: Omit<ToastData, "id">) => void;
}) {
  const [colOpen, setColOpen] = useState(false);
  const [memberOpen, setMemberOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [minRole, setMinRole] = useState("viewer");
  const [members, setMembers] = useState<Member[]>([]);
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState("viewer");
  const [error, setError] = useState("");
  const canEdit = role !== "viewer";
  const canAdmin = role === "admin" || role === "owner";

  const loadMembers = useCallback(async () => {
    const data = await api<{ members: Member[] }>("/api/members");
    setMembers(data.members);
  }, []);
  useEffect(() => { void loadMembers().catch(() => undefined); }, [loadMembers]);

  async function create() {
    setError("");
    try {
      await api("/api/collections", { method: "POST", body: JSON.stringify({ name, description, minRole }) });
      setName(""); setDescription(""); setMinRole("viewer"); setColOpen(false);
      onChanged();
      onToast({ message: t.collectionCreated, tone: "ok" });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : "Algo falhou."); }
  }
  async function addMember() {
    setError("");
    try {
      await api("/api/members", { method: "POST", body: JSON.stringify({ email: memberEmail, role: memberRole }) });
      setMemberEmail(""); setMemberRole("viewer"); setMemberOpen(false);
      await loadMembers();
      onToast({ message: t.memberAdded, tone: "ok" });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : "Algo falhou."); }
  }
  const roleOptions = ROLE_KEYS.map((r) => ({ value: r, label: t[r] }));

  return (
    <section>
      <div className="page-head">
        <h1>{t.collections} <Info text={t.infoCollections} label={t.collections} /></h1>
        {canEdit && collections.length > 0 && (
          <button type="button" className="primary-btn" onClick={() => { setError(""); setColOpen(true); }}>
            {t.newCollection}
          </button>
        )}
      </div>
      {error && !colOpen && !memberOpen && <p className="alert alert-error" role="alert">✕ {error}</p>}
      {collections.length === 0 ? (
        <div className="empty-state">
          <p>{t.emptyCollections}</p>
          {canEdit && (
            <button type="button" className="primary-btn" onClick={() => { setError(""); setColOpen(true); }}>
              {t.newCollection}
            </button>
          )}
        </div>
      ) : (
        <table className="data-table">
          <thead><tr><th>{t.collectionName}</th><th>{t.minRole}</th><th>{t.docsCount}</th><th /></tr></thead>
          <tbody>
            {collections.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.name}</strong><span className="muted block">{c.description}</span></td>
                <td>{t[c.minRole as typeof ROLE_KEYS[number]] ?? c.minRole}</td>
                <td className="num">{c.documents}</td>
                <td className="row-actions">
                  {canAdmin && (
                    <ActionMenu label={`${t.moreActions}: ${c.name}`} items={[
                      {
                        label: t.remove, danger: true,
                        onClick: () => void api(`/api/collections/${c.id}`, { method: "DELETE" })
                          .then(() => { onChanged(); onToast({ message: t.collectionRemoved, tone: "ok" }); })
                          .catch((err) => setError(err instanceof Error ? sanitizeUiError(err.message) : "Algo falhou.")),
                      },
                    ]} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="sheet">
        <div className="section-head">
          <h2>{t.members}</h2>
          {canAdmin && (
            <button type="button" className="secondary-btn" onClick={() => { setError(""); setMemberOpen(true); }}>
              {t.addMember}
            </button>
          )}
        </div>
        <ul className="member-list">
          {members.map((m) => (
            <li key={m.id}>
              <Avatar name={m.name} src={m.avatar} size={32} />
              <span><strong>{m.name}</strong><span className="muted block">{m.email}</span></span>
              <span className="badge">{t[m.role as typeof ROLE_KEYS[number]] ?? m.role}</span>
              {canAdmin && m.role !== "owner" && (
                <ActionMenu label={`${t.moreActions}: ${m.name}`} items={[
                  {
                    label: t.remove, danger: true,
                    onClick: () => void api(`/api/members/${m.id}`, { method: "DELETE" })
                      .then(() => { void loadMembers(); onToast({ message: t.memberRemoved, tone: "ok" }); })
                      .catch((err) => setError(err instanceof Error ? sanitizeUiError(err.message) : "Algo falhou.")),
                  },
                ]} />
              )}
            </li>
          ))}
        </ul>
      </div>
      {colOpen && (
        <Modal title={t.newCollection} closeLabel={t.close} onClose={() => setColOpen(false)}>
          {error && <p className="alert alert-error" role="alert">✕ {error}</p>}
          <label className="field-label" htmlFor="col-name">{t.collectionName}</label>
          <input id="col-name" className="text-input" value={name} onChange={(e) => setName(e.target.value)} />
          <label className="field-label" htmlFor="col-desc">{t.description}</label>
          <input id="col-desc" className="text-input" value={description} onChange={(e) => setDescription(e.target.value)} />
          <span className="field-label">{t.minRole}</span>
          <UiSelect label={t.minRole} value={minRole} options={roleOptions} onChange={setMinRole} />
          <div className="modal-actions">
            <button type="button" className="primary-btn" disabled={name.trim().length < 2}
              onClick={() => void create()}>{t.create}</button>
            <button type="button" className="secondary-btn" onClick={() => setColOpen(false)}>{t.cancel}</button>
          </div>
        </Modal>
      )}
      {memberOpen && (
        <Modal title={t.addMember} closeLabel={t.close} onClose={() => setMemberOpen(false)}>
          {error && <p className="alert alert-error" role="alert">✕ {error}</p>}
          <label className="field-label" htmlFor="member-email">{t.memberEmail}</label>
          <input id="member-email" className="text-input" type="email" value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)} />
          <span className="field-label">{t.role}</span>
          <UiSelect label={t.role} value={memberRole} options={roleOptions} onChange={setMemberRole} />
          <div className="modal-actions">
            <button type="button" className="primary-btn" disabled={!memberEmail.includes("@")}
              onClick={() => void addMember()}>{t.add}</button>
            <button type="button" className="secondary-btn" onClick={() => setMemberOpen(false)}>{t.cancel}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

export function AuditPanel({ t, role, refreshKey }: { t: Strings; role: string; refreshKey: number }) {
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "answered" | "lexical" | "refused">("all");
  const [selected, setSelected] = useState<QuestionRow | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);

  useEffect(() => {
    void api<{ questions: QuestionRow[] }>("/api/questions")
      .then((d) => setQuestions(d.questions)).catch(() => undefined);
    if (role === "admin" || role === "owner") {
      void api<{ audit: AuditRow[] }>("/api/audit")
        .then((d) => setAudit(d.audit)).catch(() => undefined);
    }
  }, [role, refreshKey]);

  const counts = useMemo(() => ({
    all: questions.length,
    answered: questions.filter((q) => q.status === "answered").length,
    lexical: questions.filter((q) => q.status === "lexical").length,
    refused: questions.filter((q) => q.status === "refused").length,
  }), [questions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return questions.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (!q) return true;
      return row.question.toLowerCase().includes(q) || row.userName.toLowerCase().includes(q);
    });
  }, [questions, query, statusFilter]);

  const parsedCitations = useMemo<Citation[]>(() => {
    if (!selected?.citations) return [];
    try { return JSON.parse(selected.citations) as Citation[]; } catch { return []; }
  }, [selected]);

  return (
    <section>
      <div className="page-head">
        <h1>{t.auditTitle}</h1>
      </div>
      <h2>{t.historyTitle}</h2>
      {questions.length > 0 && (
        <div className="toolbar">
          <div className="search-wrap">
            <Icon name="search" />
            <input className="search-input" type="search" value={query} aria-label={t.searchAudit}
              placeholder={t.searchAudit} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="chip-row" role="group" aria-label={t.status}>
            {([
              ["all", t.allStatuses, counts.all],
              ["answered", t.statusAnswered, counts.answered],
              ["lexical", t.statusLexical, counts.lexical],
              ["refused", t.statusRefused, counts.refused],
            ] as const).map(([key, label, count]) => (
              <button key={key} type="button" className={statusFilter === key ? "chip active" : "chip"}
                onClick={() => setStatusFilter(key)}>
                {label} <span className="num">({count})</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {filtered.length === 0 ? (
        <div className="empty-state"><p>{t.emptyQuestions}</p></div>
      ) : (
        <table className="data-table">
          <thead><tr><th>{t.ask}</th><th>{t.status}</th><th>{t.useful}</th><th>{t.members}</th></tr></thead>
          <tbody>
            {filtered.map((q) => (
              <tr key={q.id}>
                <td>
                  <button type="button" className="row-link-btn" onClick={() => setSelected(q)}>
                    {q.question}
                  </button>
                </td>
                <td>{q.status === "answered" ? `✓ ${t.answeredBadge}` : q.status === "lexical" ? `◐ ${t.lexicalBadge}` : `⊘ ${t.refusedBadge}`}</td>
                <td>{q.rating === 1 ? "✓" : q.rating === -1 ? "✕" : "—"}</td>
                <td>{q.userName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {audit.length > 0 && (
        <div className="audit-log-toggle">
          <button type="button" className="secondary-btn" aria-expanded={auditOpen}
            onClick={() => setAuditOpen((v) => !v)}>
            {auditOpen ? t.hideAuditLog : t.viewAuditLog}
          </button>
        </div>
      )}
      {auditOpen && audit.length > 0 && (
        <>
          <h2>{t.audit}</h2>
          <table className="data-table">
            <thead><tr><th>{t.audit}</th><th>{t.description}</th><th>{t.members}</th></tr></thead>
            <tbody>
              {audit.map((a) => (
                <tr key={a.id}><td className="mono">{a.action}</td><td>{a.detail}</td><td>{a.userName ?? "—"}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {selected && (
        <Drawer title={t.questionDetail} subtitle={selected.userName} closeLabel={t.close}
          onClose={() => setSelected(null)}>
          <p><strong>{selected.question}</strong></p>
          <p className={`badge badge-${selected.status}`}>
            {selected.status === "answered" ? `✓ ${t.answeredBadge}`
              : selected.status === "lexical" ? `◐ ${t.lexicalBadge}` : `⊘ ${t.refusedBadge}`}
          </p>
          {selected.answer && <p className="answer-text">{selected.answer}</p>}
          {parsedCitations.length > 0 && (
            <ol className="footnote-list">
              {parsedCitations.map((c) => (
                <li key={c.chunkId} className="footnote-item">
                  <div className="dark-note">
                    <span className="note-n">[{c.n}]</span>
                    <span className="note-doc">{c.documentTitle}</span>
                    <span className="note-meta">
                      {t.page} {c.page}{c.section ? ` · ${t.section}: ${c.section}` : ""}
                    </span>
                    <span className="note-excerpt">{c.excerpt}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <button type="button" className="secondary-btn" onClick={() => setSelected(null)}>{t.close}</button>
        </Drawer>
      )}
    </section>
  );
}

export function AccountPanel({ t, locale, user, company, role, onSaved, onToast }: {
  t: Strings; locale: Locale; user: User; company: Company; role: string;
  onSaved: (user: User, company: Company) => void;
  onToast: (toast: Omit<ToastData, "id">) => void;
}) {
  const [name, setName] = useState(user.name);
  const [avatar, setAvatar] = useState(user.avatar);
  const [companyName, setCompanyName] = useState(company.name);
  const [logo, setLogo] = useState(company.logo);
  const [photo, setPhoto] = useState(company.photo);
  const [passOpen, setPassOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [plan, setPlan] = useState("pro");
  const [provider, setProvider] = useState("pix");
  const [amount, setAmount] = useState("149.00");
  const [installments, setInstallments] = useState("1");
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [error, setError] = useState("");

  const loadSubs = useCallback(async () => {
    const data = await api<{ subscriptions: Subscription[] }>("/api/billing");
    setSubs(data.subscriptions);
  }, []);
  useEffect(() => { void loadSubs().catch(() => undefined); }, [loadSubs]);

  async function save() {
    setError("");
    try {
      const p = await api<{ user: User }>("/api/profile", {
        method: "PUT", body: JSON.stringify({ name, avatar, locale }),
      });
      let nextCompany = company;
      if (role === "admin" || role === "owner") {
        const c = await api<{ company: Company }>("/api/company", {
          method: "PUT", body: JSON.stringify({ name: companyName, logo, photo }),
        });
        nextCompany = c.company;
      }
      onSaved(p.user, nextCompany);
      onToast({ message: t.savedNotice, tone: "ok" });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : "Algo falhou."); }
  }
  async function changePassword() {
    setError("");
    try {
      await api("/api/profile/password", { method: "POST", body: JSON.stringify({ current, next }) });
      setCurrent(""); setNext(""); setPassOpen(false);
      onToast({ message: t.passwordSaved, tone: "ok" });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : "Algo falhou."); }
  }
  async function pay() {
    setError("");
    try {
      await api("/api/billing/checkout", {
        method: "POST",
        body: JSON.stringify({
          plan, provider,
          amountCents: Math.round(Number(amount.replace(",", ".")) * 100),
          installments: Number(installments),
        }),
      });
      await loadSubs();
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : "Algo falhou."); }
  }
  return (
    <section>
      <div className="page-head">
        <h1>{t.account}</h1>
        <button type="button" className="primary-btn" onClick={() => void save()}>{t.save}</button>
      </div>
      {error && !passOpen && <p className="alert alert-error" role="alert">✕ {error}</p>}
      <div className="sheet">
        <div className="section-head">
          <h2>{t.profile}</h2>
          <button type="button" className="secondary-btn" onClick={() => { setError(""); setPassOpen(true); }}>
            {t.password}
          </button>
        </div>
        <label className="field-label" htmlFor="my-name">{t.myName}</label>
        <input id="my-name" className="text-input" value={name} onChange={(e) => setName(e.target.value)} />
        <PhotoField label={t.avatar} value={avatar} onChange={setAvatar}
          changeLabel={t.changePhoto} uploadLabel={t.uploadPhoto} removeLabel={t.remove} />
        <h2>{t.company}</h2>
        <label className="field-label" htmlFor="company-name">{t.companyName}</label>
        <input id="company-name" className="text-input" value={companyName}
          onChange={(e) => setCompanyName(e.target.value)} />
        <PhotoField label={t.logo} value={logo} onChange={setLogo}
          changeLabel={t.changePhoto} uploadLabel={t.uploadPhoto} removeLabel={t.remove} />
        <PhotoField label={t.photo} value={photo} onChange={setPhoto}
          changeLabel={t.changePhoto} uploadLabel={t.uploadPhoto} removeLabel={t.remove} />
      </div>
      <div className="sheet">
        <h2>{t.billing} <Info text={t.infoBilling} label={t.billing} /></h2>
        <p className="muted">{t.starter} · {money(4900, locale)}<br />{t.pro} · {money(14900, locale)}</p>
        <span className="field-label">{t.plan}</span>
        <UiSelect label={t.plan} value={plan} onChange={(v) => {
          setPlan(v); setAmount(v === "pro" ? "149.00" : "49.00");
        }} options={[{ value: "starter", label: "Starter" }, { value: "pro", label: "Pro" }]} />
        <span className="field-label">{t.provider}</span>
        <UiSelect label={t.provider} value={provider} onChange={setProvider}
          options={[
            { value: "pix", label: t.pix }, { value: "stripe", label: t.stripe },
            { value: "mercadopago", label: t.mercadopago },
          ]} />
        <label className="field-label" htmlFor="amount">{t.amountNow}</label>
        <input id="amount" className="text-input num" inputMode="decimal" value={amount}
          onChange={(e) => setAmount(e.target.value)} />
        <span className="field-label">{t.installments}</span>
        <UiSelect label={t.installments} value={installments} onChange={setInstallments}
          options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}x` }))} />
        <p className="muted">{t.partialHint}</p>
        <button type="button" className="secondary-btn" onClick={() => void pay()}>{t.pay}</button>
        <ul className="sub-list">
          {subs.map((s) => (
            <li key={s.id}>
              <strong>{s.plan}</strong> · {s.provider} · {money(s.amountCents, locale)} · {s.installments}x · {s.status}
              {s.checkoutUrl && <> · <a href={s.checkoutUrl}>{t.openCheckout}</a></>}
              {s.pixCode && <span className="pix-code">{t.pixCopy}: <code>{s.pixCode}</code></span>}
            </li>
          ))}
        </ul>
      </div>
      {passOpen && (
        <Modal title={t.password} closeLabel={t.close} onClose={() => setPassOpen(false)}>
          {error && <p className="alert alert-error" role="alert">✕ {error}</p>}
          <label className="field-label" htmlFor="cur-pass">{t.currentPassword}</label>
          <input id="cur-pass" className="text-input" type="password" value={current}
            onChange={(e) => setCurrent(e.target.value)} />
          <label className="field-label" htmlFor="new-pass">{t.newPassword}</label>
          <input id="new-pass" className="text-input" type="password" value={next}
            onChange={(e) => setNext(e.target.value)} />
          <div className="modal-actions">
            <button type="button" className="primary-btn" disabled={next.length < 8}
              onClick={() => void changePassword()}>{t.password}</button>
            <button type="button" className="secondary-btn" onClick={() => setPassOpen(false)}>{t.cancel}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

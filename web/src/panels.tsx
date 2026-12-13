import { useCallback, useEffect, useState } from "react";
import {
  api, fileToBase64, money, type AuditRow, type Collection, type Company, type DocRow,
  type Member, type QuestionRow, type Subscription, type User,
} from "./api.js";
import type { Locale, Strings } from "./i18n.js";
import { Avatar, FileField, Info, Modal, PhotoField, UiSelect } from "./components.js";

const ROLE_KEYS = ["viewer", "editor", "admin", "owner"] as const;

export function DocumentsPanel({ t, collections, canEdit, refreshKey, onChanged }: {
  t: Strings; collections: Collection[]; canEdit: boolean; refreshKey: number; onChanged: () => void;
}) {
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [collectionId, setCollectionId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const load = useCallback(async () => {
    const data = await api<{ documents: DocRow[] }>("/api/documents");
    setDocs(data.documents);
  }, []);
  useEffect(() => { void load().catch(() => undefined); }, [load, refreshKey]);

  async function upload() {
    if (!file) return;
    setError(""); setNotice("");
    try {
      const contentBase64 = await fileToBase64(file);
      const data = await api<{ document: { chunks: number; pages: number } }>("/api/documents", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim() || file.name.replace(/\.[^.]+$/, ""),
          filename: file.name, collectionId: collectionId || null, contentBase64,
        }),
      });
      setNotice(`✓ ${data.document.chunks} ${t.chunks} · ${data.document.pages} ${t.pages}`);
      setTitle(""); setFile(null);
      await load(); onChanged();
    } catch (err) { setError(err instanceof Error ? err.message : "Algo falhou."); }
  }
  async function act(path: string, method: string) {
    setError("");
    try { await api(path, { method }); await load(); onChanged(); }
    catch (err) { setError(err instanceof Error ? err.message : "Algo falhou."); }
  }
  return (
    <section>
      <h1>{t.documents}</h1>
      {canEdit && (
        <div className="sheet">
          <h2>{t.uploadTitle}</h2>
          <label className="field-label" htmlFor="doc-title">{t.docTitle}</label>
          <input id="doc-title" className="text-input" value={title}
            onChange={(e) => setTitle(e.target.value)} />
          <FileField label={t.chooseFile} file={file} onChange={setFile} />
          <UiSelect label={t.collections} value={collectionId}
            options={[{ value: "", label: t.allCollections },
              ...collections.map((c) => ({ value: c.id, label: c.name }))]}
            onChange={setCollectionId} />
          <button type="button" className="primary-btn" disabled={!file} onClick={() => void upload()}>
            {t.uploadButton}
          </button>
          {notice && <p className="alert alert-ok" role="status">{notice}</p>}
        </div>
      )}
      {error && <p className="alert alert-error" role="alert">✕ {error}</p>}
      {docs.length === 0 ? <p className="muted">{t.emptyDocs}</p> : (
        <table className="data-table">
          <thead><tr><th>{t.docTitle}</th><th>{t.pages}</th><th>{t.chunks}</th><th>{t.status}</th><th /></tr></thead>
          <tbody>
            {docs.map((d) => (
              <tr key={d.id}>
                <td><strong>{d.title}</strong><span className="muted block">{d.filename}</span></td>
                <td className="num">{d.pages}</td>
                <td className="num">{d.chunks}</td>
                <td>{d.status === "indexed" ? "✓" : d.status}</td>
                <td className="row-actions">
                  {canEdit && (
                    <>
                      <button type="button" className="ghost-btn"
                        onClick={() => void act(`/api/documents/${d.id}/reindex`, "POST")}>{t.reindex}</button>
                      <button type="button" className="ghost-btn danger"
                        onClick={() => setConfirmId(d.id)}>{t.remove}</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {confirmId && (
        <Modal title={t.confirmRemove} onClose={() => setConfirmId(null)}>
          <div className="ask-row">
            <button type="button" className="primary-btn danger-btn"
              onClick={() => { void act(`/api/documents/${confirmId}`, "DELETE"); setConfirmId(null); }}>
              {t.remove}
            </button>
            <button type="button" className="secondary-btn" onClick={() => setConfirmId(null)}>{t.cancel}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

export function CollectionsPanel({ t, collections, role, onChanged }: {
  t: Strings; collections: Collection[]; role: string; onChanged: () => void;
}) {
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
      setName(""); setDescription(""); onChanged();
    } catch (err) { setError(err instanceof Error ? err.message : "Algo falhou."); }
  }
  async function addMember() {
    setError("");
    try {
      await api("/api/members", { method: "POST", body: JSON.stringify({ email: memberEmail, role: memberRole }) });
      setMemberEmail(""); await loadMembers();
    } catch (err) { setError(err instanceof Error ? err.message : "Algo falhou."); }
  }
  const roleOptions = ROLE_KEYS.map((r) => ({ value: r, label: t[r] }));
  return (
    <section>
      <h1>{t.collections} <Info text={t.infoCollections} label={t.collections} /></h1>
      {error && <p className="alert alert-error" role="alert">✕ {error}</p>}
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
                  <button type="button" className="ghost-btn danger" onClick={() => {
                    void api(`/api/collections/${c.id}`, { method: "DELETE" }).then(onChanged);
                  }}>{t.remove}</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {canEdit && (
        <div className="sheet">
          <h2>{t.newCollection}</h2>
          <label className="field-label" htmlFor="col-name">{t.collectionName}</label>
          <input id="col-name" className="text-input" value={name} onChange={(e) => setName(e.target.value)} />
          <label className="field-label" htmlFor="col-desc">{t.description}</label>
          <input id="col-desc" className="text-input" value={description} onChange={(e) => setDescription(e.target.value)} />
          <span className="field-label">{t.minRole}</span>
          <UiSelect label={t.minRole} value={minRole} options={roleOptions} onChange={setMinRole} />
          <button type="button" className="primary-btn" disabled={name.trim().length < 2}
            onClick={() => void create()}>{t.create}</button>
        </div>
      )}
      <div className="sheet">
        <h2>{t.members}</h2>
        <ul className="member-list">
          {members.map((m) => (
            <li key={m.id}>
              <Avatar name={m.name} src={m.avatar} size={32} />
              <span><strong>{m.name}</strong><span className="muted block">{m.email}</span></span>
              <span className="badge">{t[m.role as typeof ROLE_KEYS[number]] ?? m.role}</span>
              {canAdmin && m.role !== "owner" && (
                <button type="button" className="ghost-btn danger" onClick={() => {
                  void api(`/api/members/${m.id}`, { method: "DELETE" }).then(loadMembers);
                }}>{t.remove}</button>
              )}
            </li>
          ))}
        </ul>
        {canAdmin && (
          <>
            <label className="field-label" htmlFor="member-email">{t.memberEmail}</label>
            <input id="member-email" className="text-input" type="email" value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)} />
            <span className="field-label">{t.role}</span>
            <UiSelect label={t.role} value={memberRole} options={roleOptions} onChange={setMemberRole} />
            <button type="button" className="primary-btn" disabled={!memberEmail.includes("@")}
              onClick={() => void addMember()}>{t.add}</button>
          </>
        )}
      </div>
    </section>
  );
}

export function AuditPanel({ t, role, refreshKey }: { t: Strings; role: string; refreshKey: number }) {
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  useEffect(() => {
    void api<{ questions: QuestionRow[] }>("/api/questions")
      .then((d) => setQuestions(d.questions)).catch(() => undefined);
    if (role === "admin" || role === "owner") {
      void api<{ audit: AuditRow[] }>("/api/audit")
        .then((d) => setAudit(d.audit)).catch(() => undefined);
    }
  }, [role, refreshKey]);
  return (
    <section>
      <h1>{t.auditTitle}</h1>
      <h2>{t.historyTitle}</h2>
      <table className="data-table">
        <thead><tr><th>{t.ask}</th><th>{t.status}</th><th>{t.useful}</th><th>{t.members}</th></tr></thead>
        <tbody>
          {questions.map((q) => (
            <tr key={q.id}>
              <td>{q.question}</td>
              <td>{q.status === "answered" ? `✓ ${t.answeredBadge}` : q.status === "lexical" ? `◐ ${t.lexicalBadge}` : `⊘ ${t.refusedBadge}`}</td>
              <td>{q.rating === 1 ? "✓" : q.rating === -1 ? "✕" : "—"}</td>
              <td>{q.userName}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {audit.length > 0 && (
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
    </section>
  );
}

export function AccountPanel({ t, locale, user, company, role, onSaved }: {
  t: Strings; locale: Locale; user: User; company: Company; role: string;
  onSaved: (user: User, company: Company) => void;
}) {
  const [name, setName] = useState(user.name);
  const [avatar, setAvatar] = useState(user.avatar);
  const [companyName, setCompanyName] = useState(company.name);
  const [logo, setLogo] = useState(company.logo);
  const [photo, setPhoto] = useState(company.photo);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [plan, setPlan] = useState("pro");
  const [provider, setProvider] = useState("pix");
  const [amount, setAmount] = useState("149.00");
  const [installments, setInstallments] = useState("1");
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const loadSubs = useCallback(async () => {
    const data = await api<{ subscriptions: Subscription[] }>("/api/billing");
    setSubs(data.subscriptions);
  }, []);
  useEffect(() => { void loadSubs().catch(() => undefined); }, [loadSubs]);

  async function save() {
    setError(""); setNotice("");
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
      setNotice(`✓ ${t.save}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Algo falhou."); }
  }
  async function changePassword() {
    setError(""); setNotice("");
    try {
      await api("/api/profile/password", { method: "POST", body: JSON.stringify({ current, next }) });
      setCurrent(""); setNext(""); setNotice(`✓ ${t.password}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Algo falhou."); }
  }
  async function pay() {
    setError(""); setNotice("");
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
    } catch (err) { setError(err instanceof Error ? err.message : "Algo falhou."); }
  }
  return (
    <section>
      <h1>{t.account}</h1>
      {error && <p className="alert alert-error" role="alert">✕ {error}</p>}
      {notice && <p className="alert alert-ok" role="status">{notice}</p>}
      <div className="sheet">
        <h2>{t.profile}</h2>
        <label className="field-label" htmlFor="my-name">{t.myName}</label>
        <input id="my-name" className="text-input" value={name} onChange={(e) => setName(e.target.value)} />
        <PhotoField label={t.avatar} value={avatar} onChange={setAvatar} />
        <h2>{t.company}</h2>
        <label className="field-label" htmlFor="company-name">{t.companyName}</label>
        <input id="company-name" className="text-input" value={companyName}
          onChange={(e) => setCompanyName(e.target.value)} />
        <PhotoField label={t.logo} value={logo} onChange={setLogo} />
        <PhotoField label={t.photo} value={photo} onChange={setPhoto} />
        <button type="button" className="primary-btn" onClick={() => void save()}>{t.save}</button>
      </div>
      <div className="sheet">
        <h2>{t.password}</h2>
        <label className="field-label" htmlFor="cur-pass">{t.currentPassword}</label>
        <input id="cur-pass" className="text-input" type="password" value={current}
          onChange={(e) => setCurrent(e.target.value)} />
        <label className="field-label" htmlFor="new-pass">{t.newPassword}</label>
        <input id="new-pass" className="text-input" type="password" value={next}
          onChange={(e) => setNext(e.target.value)} />
        <button type="button" className="secondary-btn" disabled={next.length < 8}
          onClick={() => void changePassword()}>{t.password}</button>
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
        <button type="button" className="primary-btn" onClick={() => void pay()}>{t.pay}</button>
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
    </section>
  );
}

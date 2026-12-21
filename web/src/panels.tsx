import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  api, fileToBase64, sanitizeUiError, type AuditRow, type Citation, type Collection, type Company,
  type DocRow, type Member, type QuestionRow, type User,
} from "./api.js";
import type { Strings } from "./i18n.js";
import {
  ActionMenu, Avatar, ChipCombobox, Drawer, FileField, Icon, Info, Modal, PhotoField,
  Segmented, UiSelect, type ToastData,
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
  const [colFilter, setColFilter] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editDoc, setEditDoc] = useState<DocRow | null>(null);
  const [editFile, setEditFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [collectionId, setCollectionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmId, setConfirmId] = useState<DocRow | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const data = await api<{ documents: DocRow[] }>("/api/documents");
    setDocs(data.documents);
  }, []);
  useEffect(() => { void load().catch(() => undefined); }, [load, refreshKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !["TEXTAREA", "INPUT"].includes((e.target as HTMLElement).tagName)) {
        e.preventDefault(); searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const collectionNames = useMemo(() =>
    new Map(collections.map((c) => [c.id, c.name])), [collections]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs.filter((d) => {
      if (statusFilter !== "all" && d.status !== statusFilter) return false;
      if (colFilter.length > 0 && (!d.collectionId || !colFilter.includes(d.collectionId))) return false;
      if (!q) return true;
      return d.title.toLowerCase().includes(q) || d.filename.toLowerCase().includes(q);
    });
  }, [docs, query, colFilter, statusFilter]);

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
      setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed);
    } finally { setBusy(false); }
  }
  async function act(path: string, method: string, toastMessage: string, undo?: { label: string; action: () => Promise<void> }) {
    setError("");
    try {
      await api(path, { method });
      await load(); onChanged();
      onToast({ message: toastMessage, tone: "ok", actionLabel: undo?.label, onAction: () => { void undo?.action(); } });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed); }
  }
  async function saveEdit() {
    if (!editDoc) return;
    setError(""); setBusy(true);
    try {
      const body: Record<string, string> = { title: editDoc.title };
      if (editFile) {
        body.filename = editFile.name;
        body.contentBase64 = await fileToBase64(editFile);
      }
      await api(`/api/documents/${editDoc.id}`, { method: "PUT", body: JSON.stringify(body) });
      setEditDoc(null); setEditFile(null);
      await load(); onChanged();
      onToast({ message: t.docEdited, tone: "ok", actionLabel: t.askNow, onAction: onGoAsk });
    } catch (err) {
      setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed);
    } finally { setBusy(false); }
  }

  return (
    <section>
      <div className="page-head">
        <h1>{t.documents}</h1>
        {canEdit && docs.length > 0 && (
          <button type="button" className="primary-btn" onClick={() => { setError(""); setUploadOpen(true); }}>
            <Icon name="plus" /> {t.uploadCta}
          </button>
        )}
      </div>
      {error && !uploadOpen && !editDoc && !confirmId && <p className="alert alert-error" role="alert">{error}</p>}
      {filtered.length === 0 && docs.length > 0 ? (
        <div className="empty-state"><p>{t.noFilterMatch}</p></div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <p>{t.emptyDocs}</p>          {canEdit && (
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
                placeholder={t.searchDocs} ref={searchRef} onChange={(e) => setQuery(e.target.value)} />
            </div>
            {collections.length > 0 && (
              <ChipCombobox label={t.filterCollection} emptyLabel={t.filterCollectionEmpty}
                values={colFilter} onChange={setColFilter}
                options={collections.map((c) => ({ value: c.id, label: c.name }))} />
            )}
            <Segmented label={t.docStatus} value={statusFilter} onChange={setStatusFilter}
              options={[
                { value: "all", label: t.statusAll },
                { value: "indexed", label: t.statusIndexed },
                { value: "archived", label: t.statusArchived },
              ]} />
          </div>
          <table className="data-table">
            <thead><tr>
              <th>{t.docTitle}</th><th>{t.collectionCol}</th><th>{t.pages}</th>
              <th>{t.chunks}</th><th>{t.docStatus}</th><th />
            </tr></thead>
            <tbody>
              {filtered.map((d) => (
                <tr key={d.id} className={d.status === "archived" ? "archived-row" : ""}>
                  <td><strong>{d.title}</strong><span className="muted block">{d.filename}</span></td>
                  <td>{d.collectionId ? collectionNames.get(d.collectionId) ?? "—" : "—"}</td>
                  <td className="num">{d.pages}</td>
                  <td className="num">{d.chunks}</td>
                  <td><span className={d.status === "indexed" ? "badge badge-answered" : "badge"}>{d.status === "indexed" ? t.statusIndexed : t.statusArchived}</span></td>
                  <td className="row-actions">
                    {canEdit && (
                      <ActionMenu label={`${t.moreActions}: ${d.title}`} items={[
                        { label: t.editDoc, onClick: () => { setError(""); setEditFile(null); setEditDoc({ ...d, title: d.title }); } },
                        { label: t.reindex, onClick: () => void act(`/api/documents/${d.id}/reindex`, "POST", t.docReindexed) },
                        d.status === "indexed"
                          ? { label: t.archive, onClick: () => void act(`/api/documents/${d.id}/archive`, "POST", t.docArchived, {
                              label: t.undo,
                              action: async () => {
                                await api(`/api/documents/${d.id}/restore`, { method: "POST", body: "{}" });
                                await load(); onChanged();
                                onToast({ message: t.docRestored, tone: "ok" });
                              },
                            }) }
                          : { label: t.restore, onClick: () => void act(`/api/documents/${d.id}/restore`, "POST", t.docRestored) },
                        { label: t.remove, danger: true, onClick: () => setConfirmId(d) },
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
        <Modal title={t.uploadTitle} closeLabel={t.close} onClose={() => setUploadOpen(false)} wide>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
          <label className="field-label" htmlFor="doc-title">{t.docTitle}</label>
          <input id="doc-title" className="text-input" value={title} onChange={(e) => setTitle(e.target.value)} />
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
      {editDoc && (
        <Modal title={t.editTitle} closeLabel={t.close} onClose={() => setEditDoc(null)} wide>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
          <label className="field-label" htmlFor="edit-title">{t.docTitle}</label>
          <input id="edit-title" className="text-input" value={editDoc.title}
            onChange={(e) => setEditDoc({ ...editDoc, title: e.target.value })} />
          <span className="field-label">{t.replaceFile}</span>
          <FileField label={t.chooseFile} file={editFile} onChange={setEditFile} />
          <div className="modal-actions">
            <button type="button" className="primary-btn" disabled={busy || editDoc.title.trim().length < 2}
              onClick={() => void saveEdit()}>{t.save}</button>
            <button type="button" className="secondary-btn" onClick={() => setEditDoc(null)}>{t.cancel}</button>
          </div>
        </Modal>
      )}
      {confirmId && (
        <Modal title={t.confirmRemove} closeLabel={t.close} onClose={() => setConfirmId(null)}>
          <p>{t.confirmRemoveBody}</p>
          <div className="modal-actions">
            <button type="button" className="primary-btn danger-btn"
              onClick={() => {
                const doc = confirmId;
                setConfirmId(null);
                void act(`/api/documents/${doc.id}`, "DELETE", t.docRemoved);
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
  const [editCol, setEditCol] = useState<Collection | null>(null);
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
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed); }
  }
  async function saveEdit() {
    if (!editCol) return;
    setError("");
    try {
      await api(`/api/collections/${editCol.id}`, {
        method: "PUT",
        body: JSON.stringify({ name: editCol.name, description: editCol.description, minRole: editCol.minRole }),
      });
      setEditCol(null);
      onChanged();
      onToast({ message: t.collectionEdited, tone: "ok" });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed); }
  }
  async function addMember() {
    setError("");
    try {
      await api("/api/members", { method: "POST", body: JSON.stringify({ email: memberEmail, role: memberRole }) });
      setMemberEmail(""); setMemberRole("viewer"); setMemberOpen(false);
      await loadMembers();
      onToast({ message: t.memberAdded, tone: "ok" });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed); }
  }
  const roleOptions = ROLE_KEYS.map((r) => ({ value: r, label: t[r] }));

  return (
    <section>
      <div className="page-head">
        <h1>{t.collections} <Info text={t.infoCollections} label={t.collections} /></h1>
        {canEdit && (
          <button type="button" className="primary-btn" onClick={() => { setError(""); setName(""); setDescription(""); setMinRole("viewer"); setColOpen(true); }}>
            <Icon name="plus" /> {t.newCollection}
          </button>
        )}
      </div>
      {error && !colOpen && !memberOpen && !editCol && <p className="alert alert-error" role="alert">{error}</p>}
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
          <thead><tr><th>{t.collectionName}</th><th>{t.minRole}</th><th>{t.documents}</th><th /></tr></thead>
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
                        label: t.editDoc,
                        onClick: () => { setError(""); setEditCol(c); },
                      },
                      {
                        label: t.remove, danger: true,
                        onClick: () => void api(`/api/collections/${c.id}`, { method: "DELETE" })
                          .then(() => { onChanged(); onToast({ message: t.collectionRemoved, tone: "ok" }); })
                          .catch((err) => setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed)),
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
              <Icon name="plus" /> {t.addMember}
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
                      .catch((err) => setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed)),
                  },
                ]} />
              )}
            </li>
          ))}
        </ul>
      </div>
      {colOpen && (
        <Modal title={t.newCollection} closeLabel={t.close} onClose={() => setColOpen(false)}>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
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
      {editCol && (
        <Modal title={t.editCollection} closeLabel={t.close} onClose={() => setEditCol(null)}>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
          <label className="field-label" htmlFor="edit-col-name">{t.collectionName}</label>
          <input id="edit-col-name" className="text-input" value={editCol.name}
            onChange={(e) => setEditCol({ ...editCol, name: e.target.value })} />
          <label className="field-label" htmlFor="edit-col-desc">{t.description}</label>
          <input id="edit-col-desc" className="text-input" value={editCol.description}
            onChange={(e) => setEditCol({ ...editCol, description: e.target.value })} />
          <span className="field-label">{t.minRole}</span>
          <UiSelect label={t.minRole} value={editCol.minRole} options={roleOptions}
            onChange={(v) => setEditCol({ ...editCol, minRole: v })} />
          <div className="modal-actions">
            <button type="button" className="primary-btn" disabled={editCol.name.trim().length < 2}
              onClick={() => void saveEdit()}>{t.save}</button>
            <button type="button" className="secondary-btn" onClick={() => setEditCol(null)}>{t.cancel}</button>
          </div>
        </Modal>
      )}
      {memberOpen && (
        <Modal title={t.addMember} closeLabel={t.close} onClose={() => setMemberOpen(false)}>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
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
  const [statusFilter, setStatusFilter] = useState("all");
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

  function download(kind: string, format: string) {
    void fetch(`/api/export/${kind}?format=${format}`, { headers: {} })
      .then(async (res) => {
        if (!res.ok) throw new Error("export");
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `dalora-${kind}.${format}`;
        a.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => undefined);
  }

  return (
    <section>
      <div className="page-head">
        <h1>{t.auditTitle}</h1>
        <div className="export-row">
          <button type="button" className="secondary-btn" onClick={() => download("questions", "csv")}>{t.exportQuestions} · {t.exportCsv}</button>
          <button type="button" className="secondary-btn" onClick={() => download("questions", "json")}>{t.exportQuestions} · {t.exportJson}</button>
          <button type="button" className="secondary-btn" onClick={() => download("documents", "csv")}>{t.exportDocuments} · {t.exportCsv}</button>
          {(role === "admin" || role === "owner") && (
            <button type="button" className="secondary-btn" onClick={() => download("audit", "csv")}>{t.exportAudit} · {t.exportCsv}</button>
          )}
        </div>
      </div>
      <h2>{t.historyTitle}</h2>
      {questions.length > 0 && (
        <div className="toolbar">
          <div className="search-wrap">
            <Icon name="search" />
            <input className="search-input" type="search" value={query} aria-label={t.searchAudit}
              placeholder={t.searchAudit} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <Segmented label={t.status} value={statusFilter} onChange={setStatusFilter}
            options={[
              { value: "all", label: t.allStatuses },
              { value: "answered", label: t.statusAnswered },
              { value: "lexical", label: t.statusLexical },
              { value: "refused", label: t.statusRefused },
            ]} />
        </div>
      )}
      {filtered.length === 0 ? (
        <div className="empty-state"><p>{t.emptyQuestions}</p></div>
      ) : (
        <table className="data-table">
          <thead><tr><th>{t.ask}</th><th>{t.status}</th><th>{t.usefulCol}</th><th>{t.members}</th></tr></thead>
          <tbody>
            {filtered.map((q) => (
              <tr key={q.id}>
                <td>
                  <button type="button" className="row-link-btn" onClick={() => setSelected(q)}>
                    {q.question}
                  </button>
                </td>
                <td>
                  <span className={`badge badge-${q.status}`}>
                    {q.status === "answered" ? t.answeredBadge
                      : q.status === "lexical" ? t.lexicalBadge : t.refusalBadge}
                  </span>
                </td>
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
            {selected.status === "answered" ? t.answeredBadge
              : selected.status === "lexical" ? t.lexicalBadge : t.refusalBadge}
          </p>
          {selected.answer && <p className="answer-text serif">{selected.answer}</p>}
          {parsedCitations.length > 0 && (
            <ol className="sources-list">
              {parsedCitations.map((c) => (
                <li key={c.chunkId}>
                  <div className="source-card static">
                    <span className="source-head">
                      <span className="note-n">[{c.n}]</span>
                      <span className="note-doc">{c.documentTitle}</span>
                    </span>
                    <span className="note-meta mono">
                      {t.page} {c.page}{c.section ? ` · ${t.section}: ${c.section}` : ""}
                    </span>
                    <blockquote className="excerpt-full serif">{c.excerpt}</blockquote>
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
  t: Strings; locale: string; user: User; company: Company; role: string;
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
  const [error, setError] = useState("");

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
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed); }
  }
  async function changePassword() {
    setError("");
    try {
      await api("/api/profile/password", { method: "POST", body: JSON.stringify({ current, next }) });
      setCurrent(""); setNext(""); setPassOpen(false);
      onToast({ message: t.passwordSaved, tone: "ok" });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed); }
  }
  return (
    <section>
      <div className="page-head">
        <h1>{t.account}</h1>
        <button type="button" className="primary-btn" onClick={() => void save()}>{t.save}</button>
      </div>
      {error && !passOpen && <p className="alert alert-error" role="alert">{error}</p>}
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
      {passOpen && (
        <Modal title={t.password} closeLabel={t.close} onClose={() => setPassOpen(false)}>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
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

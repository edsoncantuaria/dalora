import { useCallback, useEffect, useRef, useState } from "react";
import { api, money, sanitizeUiError, type Collection, type Company, type User } from "./api.js";
import { STRINGS, type Locale } from "./i18n.js";
import { Avatar, Icon, Modal, Toast, type ToastData } from "./components.js";
import { LangSwitch } from "./lang-switch.js";
import { AskPanel } from "./panels-ask.js";
import { AccountPanel, AuditPanel, CollectionsPanel, DocumentsPanel } from "./panels.js";

type Tab = "ask" | "documents" | "collections" | "audit" | "account";
interface Me { user: User; company: Company; role: string; aiConfigured: boolean }
interface Summary {
  documents: number; chunks: number; questions: number; refused: number; useful: number;
  plan: string; aiConfigured: boolean;
}

export default function App() {
  const [locale, setLocale] = useState<Locale>(
    () => (localStorage.getItem("talpa-locale") as Locale | null) ?? "pt-BR");
  const t = STRINGS[locale];
  const [me, setMe] = useState<Me | null>(null);
  const [tab, setTab] = useState<Tab>("ask");
  const [collections, setCollections] = useState<Collection[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [authMode, setAuthMode] = useState<"login" | "register" | "forgot" | "reset" | null>(null);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [highlightNote, setHighlightNote] = useState(false);
  const [demoQ, setDemoQ] = useState<1 | 2>(1);

  const showToast = useCallback((next: Omit<ToastData, "id">) => {
    setToast({ ...next, id: Date.now() });
  }, []);

  const refresh = useCallback(async () => {
    const [cols, sum] = await Promise.all([
      api<{ collections: Collection[] }>("/api/collections"),
      api<Summary>("/api/summary"),
    ]);
    setCollections(cols.collections);
    setSummary(sum);
  }, []);

  useEffect(() => {
    localStorage.setItem("talpa-locale", locale);
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verify = params.get("verify");
    if (verify) {
      void api("/api/auth/token", { method: "POST", body: JSON.stringify({ kind: "verify", token: verify }) })
        .then(() => showToast({ message: STRINGS[locale].verifyDone, tone: "ok" }))
        .catch(() => undefined);
    }
    if (params.get("reset")) setAuthMode("reset");
    if (localStorage.getItem("talpa-session") === "1") {
      void api<Me>("/api/me").then((data) => { setMe(data); void refresh(); }).catch(() => undefined);
    }
  }, []);

  async function onAuthed(data: Me) {
    localStorage.setItem("talpa-session", "1");
    setMe(data);
    setAuthMode(null);
    await refresh();
  }
  async function logout() {
    await api("/api/auth/logout", { method: "POST", body: "{}" }).catch(() => undefined);
    localStorage.removeItem("talpa-session");
    setMe(null);
  }
  const bump = useCallback(() => {
    setRefreshKey((k) => k + 1);
    void refresh().catch(() => undefined);
  }, [refresh]);

  const langSelect = <LangSwitch locale={locale} label={t.language} onChange={setLocale} />;
  const isDemo = new URLSearchParams(window.location.search).get("demo") === "1";

  if (!me) {
    return (
      <div className="landing">
        <header className="landing-head">
          <span className="brand"><span className="brand-mark" aria-hidden="true">Ta</span> Talpa</span>
          <div className="landing-actions">
            {langSelect}
            <button type="button" className="ghost-btn" onClick={() => setAuthMode("login")}>{t.enter}</button>
          </div>
        </header>
        <main className="landing-main">
          <div className="landing-doc">
            <h1>{t.tagline}</h1>
            <p className="hero-sub">
              {t.heroSub}<button type="button" className="cite-ref"
                aria-label={t.marginTitle}
                onClick={() => setHighlightNote((v) => !v)}>[1]</button>
            </p>
            <div className="ask-row">
              <button type="button" className="primary-btn big" onClick={() => setAuthMode("register")}>
                {t.createAccount}
              </button>
              <button type="button" className="secondary-btn" onClick={() => setAuthMode("login")}>
                {t.enter}
              </button>
            </div>
            <div className="demo-ask" role="group" aria-label={t.marginTitle}>
              <button type="button" aria-pressed={demoQ === 1}
                className={demoQ === 1 ? "demo-chip active" : "demo-chip"}
                onClick={() => { setDemoQ(1); setHighlightNote(true); }}>{t.demoQ1}</button>
              <button type="button" aria-pressed={demoQ === 2}
                className={demoQ === 2 ? "demo-chip active" : "demo-chip"}
                onClick={() => { setDemoQ(2); setHighlightNote(false); }}>{t.demoQ2}</button>
              <p className="demo-answer" key={demoQ} aria-live="polite">
                {demoQ === 1
                  ? <>{t.demoA1}<button type="button" className="cite-ref" aria-label={t.marginTitle}
                      onClick={() => setHighlightNote((v) => !v)}>[1]</button>.</>
                  : <span className="demo-refused">{t.demoRefused}</span>}
              </p>
            </div>
            <h2>{t.howTitle}</h2>
            <ol className="how-list">
              <li>{t.how1}</li><li>{t.how2}</li><li>{t.how3}</li>
            </ol>
            <h2>{t.refusalTitle}</h2>
            <p>{t.refusalBody}</p>
            <h2>{t.priceTitle}</h2>
            <p className="price-line">{money(4900, locale)} — {t.starter}</p>
            <p className="price-line">{money(14900, locale)} — {t.pro}</p>
          </div>
          <aside className="landing-margin" aria-label={t.marginTitle}>
            <h2>{t.marginTitle}</h2>
            <ol className="margin-notes">
              <li className={highlightNote ? "margin-note highlighted" : "margin-note"}>
                <div className="dark-note">
                  <span className="note-n">[1]</span>
                  <span className="note-doc">Política de reembolso (exemplo fictício)</span>
                  <span className="note-meta">{t.page} 2 · {t.section}: Prazos</span>
                  <span className="note-excerpt">
                    “O cliente pode pedir reembolso em até 30 dias corridos após a compra,
                    com o valor devolvido pelo mesmo meio de pagamento.”
                  </span>
                </div>
              </li>
              <li className={demoQ === 2 ? "margin-note highlighted" : "margin-note"}>
                <div className="dark-note">
                  <span className="note-n">[2]</span>
                  <span className="note-doc">{t.refusedBadge}</span>
                  <span className="note-excerpt">{t.refusalBody}</span>
                </div>
              </li>
            </ol>
            {isDemo && <p className="muted-light">{t.demoNote}</p>}
          </aside>
        </main>
        {authMode && (
          <AuthModal t={t} locale={locale} mode={authMode} setMode={setAuthMode}
            onAuthed={(data) => void onAuthed(data)}
            onNotice={(message) => showToast({ message, tone: "ok" })} />
        )}
        <Toast toast={toast} closeLabel={t.close} onClose={() => setToast(null)} />
      </div>
    );
  }

  const tabs: { key: Tab; label: string; icon: string }[] = [
    { key: "ask", label: t.ask, icon: "ask" },
    { key: "documents", label: t.documents, icon: "documents" },
    { key: "collections", label: t.collections, icon: "collections" },
    { key: "audit", label: t.audit, icon: "audit" },
    { key: "account", label: t.account, icon: "account" },
  ];
  return (
    <div className="app-shell">
      <header className="app-head">
        <span className="brand dark-brand">
          {me.company.logo
            ? <img className="company-logo" src={me.company.logo} alt={me.company.name} />
            : <span className="brand-mark" aria-hidden="true">Ta</span>}
          Talpa <span className="muted">· {me.company.name}</span>
        </span>
        <div className="app-head-actions">
          {langSelect}
          <AvatarMenu name={me.user.name} src={me.user.avatar} accountLabel={t.account}
            logoutLabel={t.logout} onAccount={() => setTab("account")} onLogout={() => void logout()} />
        </div>
      </header>
      <nav className="margin-nav" aria-label="Talpa">
        {tabs.map((item) => (
          <button key={item.key} type="button" aria-current={tab === item.key ? "page" : undefined}
            className={tab === item.key ? "nav-btn active" : "nav-btn"}
            onClick={() => setTab(item.key)}>
            <Icon name={item.icon} /> {item.label}
          </button>
        ))}
      </nav>
      <main className="app-main">
        {tab === "ask" && (
          <AskPanel t={t} locale={locale} collections={collections}
            docsCount={summary?.documents ?? 0} canEdit={me.role !== "viewer"}
            onAsked={bump} onGoDocuments={() => setTab("documents")} onToast={showToast} />
        )}
        {tab === "documents" && (
          <DocumentsPanel t={t} collections={collections} canEdit={me.role !== "viewer"}
            refreshKey={refreshKey} onChanged={bump} onGoAsk={() => setTab("ask")} onToast={showToast} />
        )}
        {tab === "collections" && (
          <CollectionsPanel t={t} collections={collections} role={me.role}
            onChanged={bump} onToast={showToast} />
        )}
        {tab === "audit" && <AuditPanel t={t} role={me.role} refreshKey={refreshKey} />}
        {tab === "account" && (
          <AccountPanel t={t} locale={locale} user={me.user} company={me.company} role={me.role}
            onSaved={(user, company) => setMe({ ...me, user, company })} onToast={showToast} />
        )}
      </main>
      <Toast toast={toast} closeLabel={t.close} onClose={() => setToast(null)} />
    </div>
  );
}

function AvatarMenu({ name, src, accountLabel, logoutLabel, onAccount, onLogout }: {
  name: string; src: string; accountLabel: string; logoutLabel: string;
  onAccount: () => void; onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open ]);
  return (
    <div className="avatar-menu" ref={ref}>
      <button type="button" className="avatar-menu-btn" aria-haspopup="menu" aria-expanded={open}
        aria-label={name} onClick={() => setOpen((v) => !v)}>
        <Avatar name={name} src={src} />
      </button>
      {open && (
        <div className="avatar-menu-list" role="menu">
          <span className="avatar-menu-head">{name}</span>
          <button type="button" role="menuitem" className="avatar-menu-item"
            onClick={() => { setOpen(false); onAccount(); }}>{accountLabel}</button>
          <button type="button" role="menuitem" className="avatar-menu-item"
            onClick={() => { setOpen(false); onLogout(); }}>{logoutLabel}</button>
        </div>
      )}
    </div>
  );
}

function AuthModal({ t, locale, mode, setMode, onAuthed, onNotice }: {
  t: typeof STRINGS["pt-BR"]; locale: Locale;
  mode: "login" | "register" | "forgot" | "reset";
  setMode: (m: "login" | "register" | "forgot" | "reset" | null) => void;
  onAuthed: (me: Me) => void; onNotice: (s: string) => void;
}) {
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const title = mode === "register" ? t.registerTitle
    : mode === "forgot" ? t.forgot : mode === "reset" ? t.resetTitle : t.loginTitle;

  async function submit() {
    setError("");
    try {
      if (mode === "register") {
        const data = await api<Me>("/api/auth/register", {
          method: "POST", body: JSON.stringify({ name, email, password, companyName, locale }),
        });
        onAuthed(data);
      } else if (mode === "login") {
        const data = await api<Me>("/api/auth/login", {
          method: "POST", body: JSON.stringify({ email, password }),
        });
        onAuthed(data);
      } else if (mode === "forgot") {
        const data = await api<{ message: string }>("/api/auth/forgot", {
          method: "POST", body: JSON.stringify({ email }),
        });
        onNotice(sanitizeUiError(data.message));
        setMode(null);
      } else {
        const resetToken = new URLSearchParams(window.location.search).get("reset") ?? "";
        await api("/api/auth/token", {
          method: "POST", body: JSON.stringify({ kind: "reset", token: resetToken, password }),
        });
        onNotice(t.verifyDone);
        setMode("login");
      }
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : "Algo falhou."); }
  }
  return (
    <Modal title={title} closeLabel={t.close} onClose={() => setMode(null)}>
      {error && <p className="alert alert-error" role="alert">✕ {error}</p>}
      {mode === "register" && (
        <>
          <label className="field-label" htmlFor="auth-name">{t.myName}</label>
          <input id="auth-name" className="text-input" value={name} onChange={(e) => setName(e.target.value)} />
          <label className="field-label" htmlFor="auth-company">{t.companyName}</label>
          <input id="auth-company" className="text-input" value={companyName}
            onChange={(e) => setCompanyName(e.target.value)} />
        </>
      )}
      {mode !== "reset" && (
        <>
          <label className="field-label" htmlFor="auth-email">{t.email}</label>
          <input id="auth-email" className="text-input" type="email" value={email}
            onChange={(e) => setEmail(e.target.value)} />
        </>
      )}
      {mode !== "forgot" && (
        <>
          <label className="field-label" htmlFor="auth-pass">
            {mode === "reset" ? t.newPassword : t.myPassword}
          </label>
          <input id="auth-pass" className="text-input" type="password" value={password}
            onChange={(e) => setPassword(e.target.value)} />
        </>
      )}
      <button type="button" className="primary-btn big" onClick={() => void submit()}>
        {mode === "register" ? t.createAccount : mode === "forgot" ? t.sendReset : t.enter}
      </button>
      <div className="auth-links">
        {mode !== "login" && (
          <button type="button" className="ghost-btn" onClick={() => setMode("login")}>{t.enter}</button>
        )}
        {mode !== "register" && (
          <button type="button" className="ghost-btn" onClick={() => setMode("register")}>{t.createAccount}</button>
        )}
        {mode === "login" && (
          <button type="button" className="ghost-btn" onClick={() => setMode("forgot")}>{t.forgot}</button>
        )}
      </div>
    </Modal>
  );
}

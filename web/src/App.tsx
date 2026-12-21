import "@fontsource/noto-sans/400.css";
import "@fontsource/noto-sans/500.css";
import "@fontsource/noto-sans/600.css";
import "@fontsource/noto-serif/400.css";
import "@fontsource/noto-serif/500.css";
import "@fontsource/noto-serif/600.css";
import "@fontsource/noto-sans-mono/400.css";
import "@fontsource/noto-sans-mono/500.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, sanitizeUiError, type Collection, type Company, type User } from "./api.js";
import { STRINGS, type Locale, type Strings } from "./i18n.js";
import { Avatar, BrandMark, Icon, Modal, Tooltip, Toast, type IconName, type ToastData } from "./components.js";
import { LangSwitch } from "./lang-switch.js";
import { Landing } from "./landing.js";
import { AskPanel } from "./panels-ask.js";
import { AccountPanel, AuditPanel, CollectionsPanel, DocumentsPanel } from "./panels.js";
import { BillingPanel } from "./panels-billing.js";

type Tab = "ask" | "documents" | "collections" | "audit" | "billing" | "account";
interface Membership { companyId: string; name: string; role: string }
interface Me { user: User; company: Company; role: string; aiConfigured: boolean; memberships: Membership[] }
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
  const [railCollapsed, setRailCollapsed] = useState(
    () => localStorage.getItem("talpa-rail") === "1");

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
    setTab("ask");
    await refresh();
  }
  async function logout() {
    await api("/api/auth/logout", { method: "POST", body: "{}" }).catch(() => undefined);
    localStorage.removeItem("talpa-session");
    setMe(null);
  }
  async function switchCompany(companyId: string) {
    await api("/api/auth/company", { method: "POST", body: JSON.stringify({ companyId }) });
    const data = await api<Me>("/api/me");
    setMe(data);
    await refresh();
    setTab("ask");
    showToast({ message: data.company.name, tone: "ok" });
  }
  const bump = useCallback(() => {
    setRefreshKey((k) => k + 1);
    void refresh().catch(() => undefined);
  }, [refresh]);

  const langSelect = <LangSwitch locale={locale} label={t.language} onChange={setLocale} />;

  function toggleRail() {
    setRailCollapsed((v) => {
      localStorage.setItem("talpa-rail", v ? "0" : "1");
      return !v;
    });
  }

  if (!me) {
    return (
      <>
        <Landing t={t} langSelect={langSelect}
          onLogin={() => setAuthMode("login")} onRegister={() => setAuthMode("register")} />
        {authMode && (
          <AuthModal t={t} locale={locale} mode={authMode} setMode={setAuthMode}
            onAuthed={(data) => void onAuthed(data)}
            onNotice={(message) => showToast({ message, tone: "ok" })} />
        )}
        <Toast toast={toast} closeLabel={t.close} onClose={() => setToast(null)} />
      </>
    );
  }

  const canAdmin = me.role === "admin" || me.role === "owner";
  const navItems: { key: Tab; label: string; icon: IconName }[] = [
    { key: "ask", label: t.ask, icon: "ask" },
    { key: "documents", label: t.documents, icon: "documents" },
    { key: "collections", label: t.collections, icon: "collections" },
    { key: "audit", label: t.audit, icon: "audit" },
    ...(canAdmin ? [{ key: "billing" as Tab, label: t.billing, icon: "billing" as IconName }] : []),
    { key: "account", label: t.account, icon: "account" },
  ];
  const mobileItems = navItems.filter((n) => n.key !== "account").slice(0, 4);

  return (
    <div className={`app-shell ${railCollapsed ? "rail-collapsed" : ""}`}>
      <nav className="rail" aria-label="Talpa">
        <div className="rail-brand">
          <BrandMark size={30} />
          <span className="rail-brand-name">Talpa</span>
        </div>
        <ul className="rail-nav">
          {navItems.map((item) => (
            <li key={item.key}>
              {railCollapsed
                ? (
                  <Tooltip label={item.label}>
                    <button type="button" aria-label={item.label}
                      aria-current={tab === item.key ? "page" : undefined}
                      className={tab === item.key ? "rail-btn active" : "rail-btn"}
                      onClick={() => setTab(item.key)}>
                      <Icon name={item.icon} />
                    </button>
                  </Tooltip>
                )
                : (
                  <button type="button"
                    aria-current={tab === item.key ? "page" : undefined}
                    className={tab === item.key ? "rail-btn active" : "rail-btn"}
                    onClick={() => setTab(item.key)}>
                    <Icon name={item.icon} /> <span>{item.label}</span>
                  </button>
                )}
            </li>
          ))}
        </ul>
        {collections.length > 0 && (
          <div className="rail-collections">
            {!railCollapsed && <p className="rail-group">{t.indexCollections}</p>}
            <ul className="rail-col-list">
              {collections.map((c) => (
                <li key={c.id}>
                  {railCollapsed
                    ? (
                      <Tooltip label={c.name}>
                        <button type="button" className="rail-col-btn" aria-label={`${c.name}: ${t.railToDocuments}`}
                          onClick={() => setTab("documents")}>
                          <span className="rail-col-dot" aria-hidden="true" />
                        </button>
                      </Tooltip>
                    )
                    : (
                      <button type="button" className="rail-col-btn"
                        aria-label={`${c.name}: ${t.railToDocuments}`}
                        onClick={() => setTab("documents")}>
                        <span className="rail-col-dot" aria-hidden="true" />
                        <span className="rail-col-name">{c.name}</span>
                      </button>
                    )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="rail-foot">
          <button type="button" className="rail-btn" aria-label={railCollapsed ? t.expandRail : t.collapseRail}
            onClick={toggleRail}>
            <span className={railCollapsed ? "rail-grip closed" : "rail-grip"} aria-hidden="true" />
            {!railCollapsed && <span>{t.collapseRail}</span>}
          </button>
        </div>
      </nav>
      <header className="app-head">
        <span className="brand dark-brand">
          {me.company.logo
            ? <img className="company-logo" src={me.company.logo} alt={me.company.name} />
            : null}
          <span className="app-head-title">{me.company.name}</span>
          {summary && (
            <span className="badge badge-mode mono">
              {summary.aiConfigured ? t.aiOn : t.aiOff}
            </span>
          )}
        </span>
        <div className="app-head-actions">
          {langSelect}
          <AvatarMenu t={t} name={me.user.name} src={me.user.avatar}
            memberships={me.memberships} currentCompanyId={me.company.id}
            onSwitch={(id) => void switchCompany(id)}
            onAccount={() => setTab("account")} onLogout={() => void logout()} />
        </div>
      </header>
      <main className="app-main">
        {tab === "ask" && (
          <AskPanel t={t} collections={collections}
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
        {tab === "billing" && canAdmin && (
          <BillingPanel t={t} locale={locale} role={me.role} refreshKey={refreshKey} onToast={showToast} />
        )}
        {tab === "account" && (
          <AccountPanel t={t} locale={locale} user={me.user} company={me.company} role={me.role}
            onSaved={(user, company) => setMe({ ...me, user, company })} onToast={showToast} />
        )}
      </main>
      <nav className="bottom-bar" aria-label="Talpa">
        {mobileItems.map((item) => (
          <button key={item.key} type="button" aria-current={tab === item.key ? "page" : undefined}
            className={tab === item.key ? "bottom-btn active" : "bottom-btn"}
            onClick={() => setTab(item.key)}>
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
      <Toast toast={toast} closeLabel={t.close} onClose={() => setToast(null)} />
    </div>
  );
}

function AvatarMenu({ t, name, src, memberships, currentCompanyId, onSwitch, onAccount, onLogout }: {
  t: Strings; name: string; src: string;
  memberships: Membership[]; currentCompanyId: string;
  onSwitch: (companyId: string) => void; onAccount: () => void; onLogout: () => void;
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
  }, [open]);
  const others = (memberships ?? []).filter((m) => m.companyId !== currentCompanyId);
  return (
    <div className="avatar-menu" ref={ref}>
      <button type="button" className="avatar-menu-btn" aria-haspopup="menu" aria-expanded={open}
        aria-label={name} onClick={() => setOpen((v) => !v)}>
        <Avatar name={name} src={src} />
      </button>
      {open && (
        <div className="avatar-menu-list" role="menu">
          <span className="avatar-menu-head">{name}</span>
          {others.length > 0 && <span className="avatar-menu-group">{t.switchCompany}</span>}
          {others.map((m) => (
            <button key={m.companyId} type="button" role="menuitem" className="avatar-menu-item"
              onClick={() => { setOpen(false); onSwitch(m.companyId); }}>
              {m.name} <span className="muted">· {t[m.role as keyof Strings] ?? m.role}</span>
            </button>
          ))}
          <button type="button" role="menuitem" className="avatar-menu-item"
            onClick={() => { setOpen(false); onAccount(); }}>{t.account}</button>
          <button type="button" role="menuitem" className="avatar-menu-item"
            onClick={() => { setOpen(false); onLogout(); }}>{t.logout}</button>
        </div>
      )}
    </div>
  );
}

function AuthModal({ t, locale, mode, setMode, onAuthed, onNotice }: {
  t: Strings; locale: Locale;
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
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed); }
  }
  return (
    <Modal title={title} closeLabel={t.close} onClose={() => setMode(null)}>
      {error && <p className="alert alert-error" role="alert">{error}</p>}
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

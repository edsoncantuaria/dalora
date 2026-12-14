import { useEffect, useRef, useState, type ReactNode } from "react";
import { MorphIcon } from "morphicons/react";
import { imageToDataUrl } from "./api.js";


const ICON_PATHS: Record<string, string[]> = {
  ask: ["M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"],
  documents: ["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6", "M9 13h6", "M9 17h6"],
  collections: ["M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"],
  audit: ["M8 6h13", "M8 12h13", "M8 18h13", "M3.5 6h.01", "M3.5 12h.01", "M3.5 18h.01"],
  account: ["M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"],
  info: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 16v-4", "M12 8h.01"],
  close: ["M18 6 6 18", "M6 6l12 12"],
  chevron: ["m6 9 6 6 6-6"],
  file: ["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6"],
  more: ["M12 12h.01", "M19 12h.01", "M5 12h.01"],
  search: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "m21 21-4.35-4.35"],
};
export function Icon({ name }: { name: string }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {(ICON_PATHS[name] ?? []).map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

/** Chevron de estado (fechado/aberto) com morph de mola; respeita reduced-motion do sistema. */
export function StateChevron({
  open,
  size = 16,
  className = "icon",
}: {
  open: boolean;
  size?: number;
  className?: string;
}) {
  return (
    <MorphIcon
      className={className}
      icon={open ? "M6 15l6-6 6 6" : "m6 9 6 6 6-6"}
      size={size}
      strokeWidth={1.5}
      reducedMotion="user"
      aria-hidden="true"
    />
  );
}

export function Info({ text, label }: { text: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="info-wrap">
      <button type="button" className="info-btn" aria-label={label} aria-expanded={open}
        onClick={() => setOpen((v) => !v)}><Icon name="info" /></button>
      {open && <span className="info-pop" role="note">{text}</span>}
    </span>
  );
}

export function Modal({ title, closeLabel = "Fechar", onClose, children }: {
  title: string; closeLabel?: string; onClose: () => void; children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}
        onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="ghost-btn" onClick={onClose} aria-label={closeLabel}><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Drawer({ title, subtitle, closeLabel = "Fechar", onClose, children }: {
  title: string; subtitle?: string; closeLabel?: string; onClose: () => void; children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}
        onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p className="note-meta">{subtitle}</p>}
          </div>
          <button type="button" className="ghost-btn" onClick={onClose} aria-label={closeLabel}>
            <Icon name="close" />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>
  );
}

export interface MenuItem { label: string; danger?: boolean; onClick: () => void }
export function ActionMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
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
  }, []);
  if (items.length === 0) return null;
  return (
    <div className="action-menu" ref={ref}>
      <button type="button" className="ghost-btn icon-only" aria-haspopup="menu" aria-expanded={open}
        aria-label={label} onClick={() => setOpen((v) => !v)}>
        <Icon name="more" />
      </button>
      {open && (
        <div className="action-menu-list" role="menu" aria-label={label}>
          {items.map((item) => (
            <button key={item.label} type="button" role="menuitem"
              className={item.danger ? "action-menu-item danger" : "action-menu-item"}
              onClick={() => { setOpen(false); item.onClick(); }}>
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export interface ToastData {
  id: number;
  message: string;
  tone?: "ok" | "warn" | "error";
  actionLabel?: string;
  onAction?: () => void;
}
export function Toast({ toast, closeLabel = "Fechar", onClose }: {
  toast: ToastData | null; closeLabel?: string; onClose: () => void;
}) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onClose, 7000);
    return () => window.clearTimeout(timer);
  }, [toast, onClose]);
  if (!toast) return null;
  const tone = toast.tone ?? "ok";
  return (
    <div className={`toast toast-${tone}`} role={tone === "error" ? "alert" : "status"}>
      <span className="toast-msg">{toast.message}</span>
      {toast.actionLabel && toast.onAction && (
        <button type="button" className="secondary-btn toast-action"
          onClick={() => { toast.onAction?.(); onClose(); }}>
          {toast.actionLabel}
        </button>
      )}
      <button type="button" className="ghost-btn icon-only" onClick={onClose} aria-label={closeLabel}>
        <Icon name="close" />
      </button>
    </div>
  );
}

export interface SelectOption { value: string; label: string }
export function UiSelect({ value, options, onChange, label }: {
  value: string; options: SelectOption[]; onChange: (v: string) => void; label: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  const current = options.find((o) => o.value === value);
  return (
    <div className="ui-select" ref={ref}>
      <button type="button" className="ui-select-btn" aria-haspopup="listbox" aria-expanded={open}
        aria-label={label} onClick={() => setOpen((v) => !v)}>
        <span>{current?.label ?? value}</span><StateChevron open={open} />
      </button>
      {open && (
        <ul className="ui-select-list" role="listbox" aria-label={label}>
          {options.map((o) => (
            <li key={o.value}>
              <button type="button" role="option" aria-selected={o.value === value}
                className={o.value === value ? "selected" : ""}
                onClick={() => { onChange(o.value); setOpen(false); }}>{o.label}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PhotoField({
  label, value, onChange, changeLabel = "Trocar", uploadLabel = "Enviar foto", removeLabel = "Remover",
}: {
  label: string; value: string; onChange: (v: string) => void;
  changeLabel?: string; uploadLabel?: string; removeLabel?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="photo-field">
      <span className="field-label">{label}</span>
      <div className="photo-row">
        {value
          ? <img className="photo-preview" src={value} alt={label} />
          : <span className="photo-empty" aria-hidden="true">{label.slice(0, 1)}</span>}
        <button type="button" className="secondary-btn" onClick={() => inputRef.current?.click()}>
          {value ? changeLabel : uploadLabel}
        </button>
        {value && (
          <button type="button" className="ghost-btn" onClick={() => onChange("")}>{removeLabel}</button>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
        aria-label={label}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void imageToDataUrl(file).then(onChange);
          e.target.value = "";
        }} />
    </div>
  );
}

export function FileField({ label, file, onChange }: {
  label: string; file: File | null; onChange: (f: File | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="photo-field">
      <button type="button" className="file-btn" onClick={() => inputRef.current?.click()}>
        <Icon name="file" /> {file ? file.name : label}
      </button>
      {file && <span className="muted">{Math.max(1, Math.round(file.size / 1024))} KB</span>}
      <input ref={inputRef} type="file" accept=".pdf,.docx,.txt,.md,.markdown" hidden
        aria-label={label}
        onChange={(e) => { onChange(e.target.files?.[0] ?? null); e.target.value = ""; }} />
    </div>
  );
}

export function Avatar({ name, src, size = 36 }: { name: string; src: string; size?: number }) {
  if (src) return <img className="avatar" src={src} alt={name} width={size} height={size} />;
  const initials = name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return <span className="avatar avatar-fallback" style={{ width: size, height: size }} aria-label={name}>{initials}</span>;
}

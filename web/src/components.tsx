import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Archive, ArchiveRestore, BookOpenCheck, ChevronDown, CircleUser, ClipboardList,
  CreditCard, Download, FileText, FolderOpen, Info as InfoIcon, LogOut, MoreHorizontal,
  MessageCircleQuestion, Pencil, Plus, RefreshCw, Search, Upload, X,
} from "lucide-react";
import { imageToDataUrl } from "./api.js";

export type IconName =
  | "ask" | "documents" | "collections" | "audit" | "billing" | "account"
  | "search" | "close" | "chevron" | "file" | "more" | "info" | "plus"
  | "upload" | "reindex" | "edit" | "archive" | "restore" | "export" | "logout";

const ICON_MAP: Record<IconName, typeof FileText> = {
  ask: MessageCircleQuestion, documents: FileText, collections: FolderOpen,
  audit: ClipboardList, billing: CreditCard, account: CircleUser,
  search: Search, close: X, chevron: ChevronDown, file: FileText,
  more: MoreHorizontal, info: InfoIcon, plus: Plus, upload: Upload,
  reindex: RefreshCw, edit: Pencil, archive: Archive, restore: ArchiveRestore,
  export: Download, logout: LogOut,
};

export function Icon({ name, className = "icon" }: { name: IconName; className?: string }) {
  const Cmp = ICON_MAP[name] ?? FileText;
  return <Cmp className={className} strokeWidth={1.5} aria-hidden="true" />;
}

export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <BookOpenCheck size={Math.round(size * 0.64)} strokeWidth={1.8} />
    </span>
  );
}

export function Info({ text, label }: { text: string; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <span className="info-wrap" ref={ref}>
      <button type="button" className="info-btn" aria-label={label} aria-expanded={open}
        onClick={() => setOpen((v) => !v)}><Icon name="info" /></button>
      {open && <span className="info-pop" role="note">{text}</span>}
    </span>
  );
}

/** Tooltip próprio (hover e foco), sem title= nativo. */
export function Tooltip({ label, side = "right", children }: {
  label: string; side?: "right" | "top"; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <span className={`tooltip-wrap side-${side}`}
      onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
      onFocusCapture={() => setOpen(true)} onBlurCapture={() => setOpen(false)}>
      {children}
      {open && <span className="tooltip-pop" role="tooltip">{label}</span>}
    </span>
  );
}

export function Modal({ title, closeLabel = "Fechar", onClose, children, wide = false }: {
  title: string; closeLabel?: string; onClose: () => void; children: ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={wide ? "modal modal-wide" : "modal"} role="dialog" aria-modal="true" aria-label={title}
        onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="ghost-btn icon-only" onClick={onClose} aria-label={closeLabel}><Icon name="close" /></button>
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
          <button type="button" className="ghost-btn icon-only" onClick={onClose} aria-label={closeLabel}>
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
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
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
    const timer = window.setTimeout(onClose, 8000);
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
export function UiSelect({ value, options, onChange, label, ariaLabel }: {
  value: string; options: SelectOption[]; onChange: (v: string) => void; label?: string; ariaLabel?: string;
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
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const current = options.find((o) => o.value === value);
  const text = label ?? ariaLabel ?? "";
  return (
    <div className="ui-select" ref={ref}>
      <button type="button" className="ui-select-btn" aria-haspopup="listbox" aria-expanded={open}
        aria-label={text} onClick={() => setOpen((v) => !v)}>
        <span className="ui-select-value">{current?.label ?? value}</span><StateChevron open={open} />
      </button>
      {open && (
        <ul className="ui-select-list" role="listbox" aria-label={text}>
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

/** Controle segmentado próprio (radio nativo nunca visível). */
export function Segmented({ value, options, onChange, label }: {
  value: string; options: SelectOption[]; onChange: (v: string) => void; label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value}
          className={o.value === value ? "segmented-item active" : "segmented-item"}
          onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Combobox multi-seleção com chips removíveis (filtro próprio, sem select nativo). */
export function ChipCombobox({ values, options, onChange, label, emptyLabel }: {
  values: string[]; options: SelectOption[]; onChange: (v: string[]) => void;
  label: string; emptyLabel: string;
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
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const selected = options.filter((o) => values.includes(o.value));
  const toggle = (value: string) => {
    onChange(values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);
  };
  return (
    <div className="chip-combobox" ref={ref}>
      <div className={open ? "chip-box open" : "chip-box"} aria-haspopup="listbox" aria-expanded={open}>
        {selected.length === 0 && (
          <button type="button" className="chip-trigger" aria-label={label} onClick={() => setOpen((v) => !v)}>
            <span className="muted">{emptyLabel}</span> <StateChevron open={open} />
          </button>
        )}
        {selected.map((o) => (
          <span key={o.value} className="chip-chip">
            {o.label}
            <button type="button" className="chip-x" aria-label={`${o.label}: ${label}`} onClick={() => toggle(o.value)}>
              <Icon name="close" />
            </button>
          </span>
        ))}
        <button type="button" className={selected.length ? "chip-open" : "chip-open hidden"} aria-label={label}
          onClick={() => setOpen((v) => !v)}>
          <StateChevron open={open} />
        </button>
      </div>
      {open && (
        <ul className="ui-select-list" role="listbox" aria-label={label}>
          {options.map((o) => (
            <li key={o.value}>
              <button type="button" role="option" aria-selected={values.includes(o.value)}
                className={values.includes(o.value) ? "selected" : ""}
                onClick={() => toggle(o.value)}>{o.label}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Chevron de estado: pacote lucide com rotação de transform, reduced-motion parado. */
export function StateChevron({ open, size = 16, className = "icon" }: {
  open: boolean; size?: number; className?: string;
}) {
  return (
    <ChevronDown className={open ? `${className} chevron-open` : className}
      size={size} strokeWidth={1.5} aria-hidden="true" />
  );
}

/** Dropzone própria para documento: clique ou arrastar, arquivo oculto atrás. */
export function FileField({ label, file, onChange, errorLabel }: {
  label: string; file: File | null; onChange: (f: File | null) => void; errorLabel?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  return (
    <div className="dropzone-wrap">
      <button type="button"
        className={drag ? "dropzone drag" : file ? "dropzone filled" : "dropzone"}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault(); setDrag(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) onChange(dropped);
        }}>
        <Icon name="upload" />
        <span className="dropzone-text">
          {file ? file.name : label}
          {file && <span className="muted block">{Math.max(1, Math.round(file.size / 1024))} KB</span>}
        </span>
      </button>
      {file && (
        <button type="button" className="ghost-btn" onClick={() => onChange(null)}>
          <Icon name="close" /> {errorLabel ?? label}
        </button>
      )}
      <input ref={inputRef} type="file" accept=".pdf,.docx,.txt,.md,.markdown" hidden
        aria-label={label}
        onChange={(e) => { onChange(e.target.files?.[0] ?? null); e.target.value = ""; }} />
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

export function Avatar({ name, src, size = 36 }: { name: string; src: string; size?: number }) {
  if (src) return <img className="avatar" src={src} alt={name} width={size} height={size} />;
  const initials = name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return <span className="avatar avatar-fallback" style={{ width: size, height: size }} aria-label={name}>{initials}</span>;
}

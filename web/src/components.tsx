import { useEffect, useRef, useState, type ReactNode } from "react";
import { imageToDataUrl } from "./api.js";

export function Info({ text, label }: { text: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="info-wrap">
      <button type="button" className="info-btn" aria-label={label} aria-expanded={open}
        onClick={() => setOpen((v) => !v)}>ⓘ</button>
      {open && <span className="info-pop" role="note">{text}</span>}
    </span>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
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
          <button type="button" className="ghost-btn" onClick={onClose} aria-label="Fechar">✕</button>
        </div>
        {children}
      </div>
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
        <span>{current?.label ?? value}</span><span aria-hidden="true">▾</span>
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

export function PhotoField({ label, value, onChange }: {
  label: string; value: string; onChange: (v: string) => void;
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
          {value ? "Trocar" : "Enviar foto"}
        </button>
        {value && (
          <button type="button" className="ghost-btn" onClick={() => onChange("")}>Remover</button>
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
        <span aria-hidden="true">▤</span> {file ? file.name : label}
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

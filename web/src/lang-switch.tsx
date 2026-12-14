import { useEffect, useRef, useState } from "react";
import type { Locale } from "./i18n.js";
import { StateChevron } from "./components.js";
import flagBr from "./assets/flags/br.svg";
import flagUs from "./assets/flags/us.svg";
import flagEs from "./assets/flags/es.svg";

const OPTIONS: { code: Locale; short: string; label: string; aria: string; flag: string }[] = [
  { code: "pt-BR", short: "PT", label: "Português", aria: "Português (Brasil)", flag: flagBr },
  { code: "en", short: "EN", label: "English", aria: "English (United States)", flag: flagUs },
  { code: "es", short: "ES", label: "Español", aria: "Español (España)", flag: flagEs },
];

export function LangSwitch({ locale, label, onChange }: {
  locale: Locale; label: string; onChange: (locale: Locale) => void;
}) {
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
  const current = OPTIONS.find((o) => o.code === locale) ?? OPTIONS[0];
  return (
    <div className="lang-switch" ref={ref}>
      <button type="button" className="lang-botao" aria-haspopup="listbox" aria-expanded={open}
        aria-label={`${label}: ${current.aria}`} onClick={() => setOpen((v) => !v)}>
        <img className="lang-flag" src={current.flag} alt="" aria-hidden="true" width={20} height={15} />
        <span>{current.short}</span>
        <StateChevron open={open} size={14} className="lang-seta" />
      </button>
      {open && (
        <div className="lang-lista" role="listbox" aria-label={label}>
          {OPTIONS.map((option) => (
            <button key={option.code} type="button" role="option"
              aria-selected={option.code === locale} aria-label={option.aria}
              onClick={() => { onChange(option.code); setOpen(false); }}>
              <img className="lang-flag" src={option.flag} alt="" aria-hidden="true" width={20} height={15} />
              <span className="lang-nome">{option.label}</span>
              <span className="lang-codigo">{option.short}</span>
              {option.code === locale && <span className="lang-ativo" aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

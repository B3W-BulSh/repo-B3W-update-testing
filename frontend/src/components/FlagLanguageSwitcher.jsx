import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "../context/LanguageContext";

function Flag({ language }) {
  return <svg viewBox="0 0 30 20" width="27" height="18" aria-hidden="true">
    {language === "vi" ? <>
      <path fill="#da251d" d="M0 0h30v20H0z" />
      <path fill="#ffdf00" d="m15 3 1.57 4.84h5.09l-4.12 2.99 1.57 4.84L15 12.68l-4.11 2.99 1.57-4.84-4.12-2.99h5.09z" />
    </> : <>
      <path fill="#fff" d="M0 0h30v20H0z" />
      {Array.from({ length: 7 }, (_, i) => <rect key={i} y={i * 40 / 13} width="30" height={20 / 13} fill="#b22234" />)}
      <path fill="#3c3b6e" d="M0 0h13v10.77H0z" />
      {Array.from({ length: 9 }, (_, row) => Array.from({ length: row % 2 ? 5 : 6 }, (_, col) =>
        <circle key={`${row}-${col}`} cx={1.1 + col * 2.15 + (row % 2 ? 1.07 : 0)} cy={.8 + row * 1.14} r=".36" fill="#fff" />))}
    </>}
  </svg>;
}

export default function FlagLanguageSwitcher({ openOnHover = true }) {
  const { lang, setLang } = useLanguage();
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!open) return undefined;
    const dismiss = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  return <div ref={root} className="gobox-language-menu"
    onMouseEnter={openOnHover ? () => setOpen(true) : undefined}
    onMouseLeave={openOnHover ? () => setOpen(false) : undefined}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={(event) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } }}>
    <button ref={trigger} type="button" className="gobox-language-trigger" aria-expanded={open} aria-controls={id}
      aria-label={lang === "vi" ? "Chọn ngôn ngữ: Tiếng Việt" : "Choose language: English"}
      onClick={() => setOpen(current => openOnHover || !current)}><Flag language={lang} /></button>
    {open && <div id={id} className="gobox-language-options" role="group" aria-label={lang === "vi" ? "Ngôn ngữ" : "Language"}>
      {[['vi', 'Tiếng Việt'], ['en', 'English']].map(([code, name]) => <button key={code} type="button" lang={code} aria-pressed={lang === code}
        onClick={() => { setLang(code); setOpen(false); trigger.current?.focus(); }}>
        <Flag language={code} /><span>{name}</span><span aria-hidden="true">{lang === code ? '✓' : ''}</span>
      </button>)}
    </div>}
  </div>;
}

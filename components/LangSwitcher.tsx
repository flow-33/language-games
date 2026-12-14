"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams, usePathname, useRouter } from "next/navigation";
import { FlagIcon } from "@/components/FlagIcon";
import { LANGS, DEFAULT_LANG, rememberLang } from "@/lib/langs";
import { BASE_PATH } from "@/lib/basePath";


export function LangSwitcher() {
  const search = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const current = search.get("lang") || DEFAULT_LANG;
  const active = LANGS.find((l) => l.code === current) || LANGS[0];
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  function setLang(code: string) {
    const params = new URLSearchParams(search.toString());
    params.set("lang", code);
    // Deck filters belong to one language; keeping them would show an empty list.
    params.delete("deckId");
    rememberLang(code, BASE_PATH);
    router.push(`${pathname}?${params.toString()}`);
    setOpen(false);
  }

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("click", onClickOutside);
    return () => document.removeEventListener("click", onClickOutside);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium shadow-sm hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-400 transition"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-label={`Language: ${active.label}`}
        aria-expanded={open}
      >
        <FlagIcon code={active.code} className="w-5 h-3.5 rounded-[2px] shadow-sm inline-block shrink-0" />
        <span className="truncate max-w-[130px] text-left text-slate-800 hidden sm:inline">{active.label}</span>
        <span className="sm:hidden text-left text-slate-800 uppercase text-xs font-semibold">{active.code}</span>
        <span
          className={
            "ml-0.5 text-[10px] transition-transform text-slate-500 " +
            (open ? "rotate-180" : "")
          }
        >
          ▼
        </span>
      </button>
      <div
        className={`absolute right-0 z-20 mt-1.5 ${open ? "" : "hidden"} rounded-xl border border-slate-200 bg-white shadow-lg min-w-[200px] overflow-hidden py-1`}
        role="listbox"
      >
        {LANGS.map((l) => (
          <button
            key={l.code}
            onClick={() => setLang(l.code)}
            role="option"
            aria-selected={l.code === active.code}
            className={`flex w-full items-center gap-2.5 px-3.5 py-2.5 text-sm transition-colors ${
              l.code === active.code ? "bg-slate-100/80 font-semibold text-slate-900" : "text-slate-700 hover:bg-slate-50"
            }`}
          >
            <FlagIcon code={l.code} className="w-5 h-3.5 rounded-[2px] shadow-sm inline-block shrink-0" />
            <span>{l.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}




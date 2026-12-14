"use client";

import { useState } from "react";
import { AddCardModal } from "@/components/AddCardModal";
import { DeckManagerModal, ManagedDeck } from "@/components/DeckManagerModal";
import { Plus, FolderCog, Download } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { withBasePath } from "@/lib/basePath";

export function CardsClient({
  children,
  decks,
  lang,
}: {
  children: React.ReactNode;
  decks: ManagedDeck[];
  lang?: string;
}) {
  const searchForAdd = useSearchParams();
  // ?add=ai (from the getting-started guide) opens the Add window on the AI tab.
  const [addModalOpen, setAddModalOpen] = useState(searchForAdd.get("add") === "ai");
  const [deckModalOpen, setDeckModalOpen] = useState(false);
  const search = useSearchParams();
  const exportQs = (format: string) => {
    const p = new URLSearchParams({ format });
    if (lang) p.set("lang", lang);
    const deckId = search.get("deckId");
    if (deckId) p.set("deckId", deckId);
    return withBasePath(`/api/export?${p.toString()}`);
  };

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Vocabulary &amp; Decks
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tap the pencil (or double-click a row) to edit. Search ignores tashkeel. Group decks into folders on the Classes page.
          </p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none [&>button]:justify-center">
          <button
            type="button"
            onClick={() => setDeckModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 transition-colors"
          >
            <FolderCog className="w-4 h-4 text-slate-500" />
            Manage Decks
          </button>
          <details className="relative">
            <summary className="list-none cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50">
              <Download className="w-4 h-4 text-slate-500" />
              <span className="hidden sm:inline">Export</span>
              <span className="sr-only sm:hidden">Export cards</span>
            </summary>
            <div className="absolute right-0 max-sm:right-auto max-sm:left-1/2 max-sm:-translate-x-1/2 z-30 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white shadow-xl p-1.5 text-sm">
              <a className="block rounded-lg px-3 py-2 hover:bg-slate-50" href={exportQs("csv")} download>
                Spreadsheet (CSV)
                <span className="block text-xs text-slate-500">Opens in Excel, Numbers or Google Sheets</span>
              </a>
              <a className="block rounded-lg px-3 py-2 hover:bg-slate-50" href={exportQs("vocab")} download>
                AI format (text)
                <span className="block text-xs text-slate-500">Can be imported again with &ldquo;From text with AI&rdquo;</span>
              </a>
              <p className="px-3 pt-1 pb-1.5 text-[11px] text-slate-400">Exports the cards shown: this language and the selected decks.</p>
            </div>
          </details>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium shadow-sm hover:bg-slate-800 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add / Import
          </button>
        </div>
      </div>

      {children}

      <AddCardModal open={addModalOpen} onClose={() => setAddModalOpen(false)} />
      <DeckManagerModal
        open={deckModalOpen}
        onClose={() => setDeckModalOpen(false)}
        decks={decks}
        defaultLang={lang}
      />
    </div>
  );
}

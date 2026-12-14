"use client";

import { useState } from "react";
import { AddCardModal } from "@/components/AddCardModal";
import { DeckManagerModal, ManagedDeck } from "@/components/DeckManagerModal";
import { Plus, FolderCog } from "lucide-react";

export function CardsClient({
  children,
  decks,
  lang,
}: {
  children: React.ReactNode;
  decks: ManagedDeck[];
  lang?: string;
}) {
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [deckModalOpen, setDeckModalOpen] = useState(false);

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

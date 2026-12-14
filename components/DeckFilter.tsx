"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Search, Pencil, Check, X } from "lucide-react";
import { withBasePath } from "@/lib/basePath";

type Deck = {
  id: string;
  name: string;
  lang: string;
  cardCount?: number;
  folderPath?: string | null;
};

export function DeckFilter({ decks, lang }: { decks: Deck[]; lang?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [localDecks, setLocalDecks] = useState<Deck[]>(decks);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [renameErr, setRenameErr] = useState<string | null>(null);
  const [savingRename, setSavingRename] = useState(false);

  const [selectedDeckIds, setSelectedDeckIds] = useState<string[]>(() => {
    const deckIdParam = searchParams.get("deckId");
    return deckIdParam ? deckIdParam.split(",").filter(Boolean) : [];
  });
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLocalDecks(decks);
  }, [decks]);

  // Update selected decks when URL changes
  useEffect(() => {
    const deckIdParam = searchParams.get("deckId");
    const deckIds = deckIdParam ? deckIdParam.split(",").filter(Boolean) : [];
    setSelectedDeckIds(deckIds);
  }, [searchParams]);

  // Close dropdown when clicking outside (use mousedown so inline DOM swaps don't falsely close)
  useEffect(() => {
    function onMouseDownOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setSearchQuery("");
        setEditingId(null);
        setRenameErr(null);
      }
    }
    document.addEventListener("mousedown", onMouseDownOutside);
    return () => document.removeEventListener("mousedown", onMouseDownOutside);
  }, []);

  function toggleDeck(deckId: string) {
    setSelectedDeckIds((prev) =>
      prev.includes(deckId)
        ? prev.filter((id) => id !== deckId)
        : [...prev, deckId]
    );
  }

  function clearSelection() {
    setSelectedDeckIds([]);
  }

  function applyFilter() {
    const params = new URLSearchParams(searchParams.toString());

    if (lang) {
      params.set("lang", lang);
    }

    if (selectedDeckIds.length > 0) {
      params.set("deckId", selectedDeckIds.join(","));
    } else {
      params.delete("deckId");
    }

    router.push(`${pathname}?${params.toString()}`);
    setOpen(false);
    setSearchQuery("");
    setEditingId(null);
  }

  async function saveInlineRename(deck: Deck) {
    const trimmed = editName.trim();
    if (!trimmed) {
      setRenameErr("Name cannot be empty");
      return;
    }
    if (trimmed === deck.name) {
      setEditingId(null);
      setRenameErr(null);
      return;
    }
    setSavingRename(true);
    setRenameErr(null);
    try {
      const res = await fetch(withBasePath("/api/decks"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: deck.id, name: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRenameErr(data?.error || "Rename failed");
        return;
      }
      setLocalDecks((prev) =>
        prev
          .map((d) => (d.id === deck.id ? { ...d, name: data.name } : d))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      setEditingId(null);
      router.refresh();
    } catch {
      setRenameErr("Network error");
    } finally {
      setSavingRename(false);
    }
  }

  const selectedDeckNames = localDecks
    .filter((d) => selectedDeckIds.includes(d.id))
    .map((d) => d.name);

  const displayText =
    selectedDeckNames.length === 0
      ? "All decks"
      : selectedDeckNames.length === 1
      ? selectedDeckNames[0]
      : `${selectedDeckNames.length} decks selected`;

  const filteredDecks = localDecks.filter((deck) =>
    `${deck.name} ${deck.folderPath ?? ""}`.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Folders: selecting one selects every deck in it and in its subfolders.
  const folderPaths = Array.from(
    new Set(
      localDecks.flatMap((d) => {
        if (!d.folderPath) return [];
        const parts = d.folderPath.split(" / ");
        return parts.map((_, i) => parts.slice(0, i + 1).join(" / "));
      })
    )
  ).sort();
  const decksInFolder = (path: string) =>
    localDecks
      .filter((d) => d.folderPath === path || d.folderPath?.startsWith(`${path} / `))
      .map((d) => d.id);
  function toggleFolder(path: string) {
    const ids = decksInFolder(path);
    const allOn = ids.every((id) => selectedDeckIds.includes(id));
    setSelectedDeckIds((prev) =>
      allOn ? prev.filter((id) => !ids.includes(id)) : Array.from(new Set([...prev, ...ids]))
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-400 min-w-[210px] max-w-full justify-between"
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <span className="truncate">{displayText}</span>
        <span
          className={`text-xs text-slate-600 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        >
          ▼
        </span>
      </button>

      {open && (
        <div className="absolute z-30 mt-1.5 w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white shadow-xl">
          {/* Search input */}
          <div className="p-2.5 border-b border-slate-100">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search decks..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                autoFocus
              />
            </div>
            {renameErr && (
              <div className="mt-1.5 text-xs text-red-600 px-1">{renameErr}</div>
            )}
          </div>

          {folderPaths.length > 0 && !searchQuery && (
            <div className="px-2.5 pt-2 pb-1 border-b border-slate-100">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5">Folders</div>
              <div className="flex flex-wrap gap-1.5 pb-1.5">
                {folderPaths.map((path) => {
                  const ids = decksInFolder(path);
                  const on = ids.length > 0 && ids.every((id) => selectedDeckIds.includes(id));
                  return (
                    <button
                      key={path}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleFolder(path)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium border transition-colors ${
                        on ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {path.split(" / ").slice(-1)[0]}
                      <span className="opacity-60"> · {ids.length}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="max-h-72 overflow-auto p-1.5">
            {localDecks.length === 0 ? (
              <div className="px-3 py-4 text-sm text-slate-500 text-center">
                No decks available{lang ? ` for this language` : ""}
              </div>
            ) : filteredDecks.length === 0 ? (
              <div className="px-3 py-4 text-sm text-slate-500 text-center">
                No decks match &ldquo;{searchQuery}&rdquo;
              </div>
            ) : (
              filteredDecks.map((deck) => {
                const isEditing = editingId === deck.id;

                if (isEditing) {
                  return (
                    <div
                      key={deck.id}
                      className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-sky-50/70"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveInlineRename(deck);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setEditingId(null);
                            setRenameErr(null);
                          }
                        }}
                        autoFocus
                        className="flex-1 min-w-0 rounded border border-sky-400 bg-white px-2 py-1 text-sm focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => saveInlineRename(deck)}
                        disabled={savingRename}
                        className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                        title="Save"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setRenameErr(null);
                        }}
                        className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={deck.id}
                    className="group flex items-center gap-2 px-2.5 py-1.5 max-md:py-2.5 hover:bg-slate-50 rounded-lg"
                  >
                    <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedDeckIds.includes(deck.id)}
                        onChange={() => toggleDeck(deck.id)}
                        className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                      />
                      <span className="text-sm text-slate-800 truncate flex-1">
                        {deck.name}
                        {deck.folderPath && (
                          <span className="block text-[11px] text-slate-400 truncate">{deck.folderPath}</span>
                        )}
                      </span>
                      {typeof deck.cardCount === "number" && (
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {deck.cardCount}
                        </span>
                      )}
                    </label>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setEditingId(deck.id);
                        setEditName(deck.name);
                        setRenameErr(null);
                      }}
                      className="opacity-0 max-md:opacity-100 group-hover:opacity-100 focus:opacity-100 p-1 max-md:p-2 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-200/70 transition-opacity"
                      title="Rename deck"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-slate-100 p-2.5 flex gap-2">
            <button
              type="button"
              onClick={clearSelection}
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={applyFilter}
              className="flex-1 rounded-lg bg-slate-900 text-white px-3 py-1.5 text-sm font-medium hover:bg-slate-800"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

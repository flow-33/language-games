"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  X,
  Plus,
  Pencil,
  Trash2,
  Check,
  Search,
  FolderOpen,
  AlertCircle,
} from "lucide-react";
import { withBasePath } from "@/lib/basePath";

export type ManagedDeck = {
  id: string;
  name: string;
  lang: string;
  cardCount: number;
};

const LANG_LABELS: Record<string, string> = {
  ar: "Arabic",
  es: "Spanish",
  hi: "Hindi",
  zh: "Chinese",
  fr: "French",
};

export function DeckManagerModal({
  open,
  onClose,
  decks,
  defaultLang,
}: {
  open: boolean;
  onClose: () => void;
  decks: ManagedDeck[];
  defaultLang?: string;
}) {
  const router = useRouter();
  const [localDecks, setLocalDecks] = useState<ManagedDeck[]>(decks);
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [newLang, setNewLang] = useState(defaultLang || "ar");
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteWithCards, setDeleteWithCards] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLocalDecks(decks);
  }, [decks]);

  useEffect(() => {
    if (defaultLang) setNewLang(defaultLang);
  }, [defaultLang]);

  useEffect(() => {
    if (!open) {
      setSearch("");
      setNewName("");
      setEditingId(null);
      setConfirmDeleteId(null);
      setDeleteWithCards(false);
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !editingId && !confirmDeleteId) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, editingId, confirmDeleteId, onClose]);

  const filteredDecks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return localDecks;
    return localDecks.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (LANG_LABELS[d.lang] || d.lang).toLowerCase().includes(q)
    );
  }, [localDecks, search]);

  if (!open) return null;

  async function handleCreate() {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setError(null);
    setCreating(true);
    try {
      const res = await fetch(withBasePath("/api/decks"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          lang: defaultLang || newLang,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to create deck.");
        return;
      }
      setLocalDecks((prev) =>
        [...prev, data].sort((a, b) => a.name.localeCompare(b.name))
      );
      setNewName("");
      router.refresh();
    } catch {
      setError("Network error creating deck.");
    } finally {
      setCreating(false);
    }
  }

  function startEdit(deck: ManagedDeck) {
    setError(null);
    setConfirmDeleteId(null);
    setEditingId(deck.id);
    setEditName(deck.name);
  }

  async function saveEdit(deck: ManagedDeck) {
    const trimmed = editName.trim();
    if (!trimmed) {
      setError("Deck name cannot be empty.");
      return;
    }
    if (trimmed === deck.name) {
      setEditingId(null);
      return;
    }
    setError(null);
    setSavingId(deck.id);
    try {
      const res = await fetch(withBasePath("/api/decks"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: deck.id, name: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to rename deck.");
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
      setError("Network error renaming deck.");
    } finally {
      setSavingId(null);
    }
  }

  async function confirmDelete(deck: ManagedDeck) {
    setError(null);
    setDeletingId(deck.id);
    try {
      const mode = deleteWithCards ? "deleteCards" : "unassign";
      const res = await fetch(
        withBasePath(`/api/decks?id=${encodeURIComponent(deck.id)}&mode=${mode}`),
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to delete deck.");
        return;
      }
      setLocalDecks((prev) => prev.filter((d) => d.id !== deck.id));
      setConfirmDeleteId(null);
      setDeleteWithCards(false);
      router.refresh();
    } catch {
      setError("Network error deleting deck.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-xs sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200 overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[85vh] pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
              <FolderOpen className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Manage Decks
              </h3>
              <p className="text-xs text-slate-500">
                Create, rename, or remove decks ({localDecks.length} total)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Create new deck */}
        <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100 space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCreate();
                }
              }}
              placeholder="New deck name (e.g. B1- Travel)..."
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
            />
            {!defaultLang && (
              <select
                value={newLang}
                onChange={(e) => setNewLang(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="ar">Arabic</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="hi">Hindi</option>
                <option value="zh">Chinese</option>
              </select>
            )}
            <button
              type="button"
              onClick={handleCreate}
              disabled={creating || !newName.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              <Plus className="w-4 h-4" />
              {creating ? "Creating..." : "Create"}
            </button>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 ring-1 ring-red-200">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Search */}
        <div className="px-5 py-2.5 border-b border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter decks..."
              className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>
        </div>

        {/* Deck list */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-2 py-1">
          {filteredDecks.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No decks match your filter.
            </div>
          ) : (
            filteredDecks.map((deck) => {
              const isEditing = editingId === deck.id;
              const isConfirmingDelete = confirmDeleteId === deck.id;

              return (
                <div
                  key={deck.id}
                  className="px-3 py-2.5 rounded-xl hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3">
                    {isEditing ? (
                      <div className="flex-1 flex items-center gap-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              saveEdit(deck);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              setEditingId(null);
                              setError(null);
                            }
                          }}
                          autoFocus
                          className="flex-1 rounded-lg border border-sky-400 bg-white px-2.5 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                        />
                        <button
                          type="button"
                          onClick={() => saveEdit(deck)}
                          disabled={savingId === deck.id}
                          className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                          title="Save name"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setError(null);
                          }}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div
                          className="flex-1 min-w-0 cursor-pointer"
                          onDoubleClick={() => startEdit(deck)}
                          title="Double-click to rename"
                        >
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {deck.name}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                            <span className="uppercase font-medium text-slate-600">
                              {LANG_LABELS[deck.lang] || deck.lang}
                            </span>
                            <span>•</span>
                            <span>
                              {deck.cardCount}{" "}
                              {deck.cardCount === 1 ? "card" : "cards"}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(deck)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
                            title="Rename deck"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setError(null);
                              setDeleteWithCards(false);
                              setConfirmDeleteId(
                                isConfirmingDelete ? null : deck.id
                              );
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                            title="Delete deck"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  {isConfirmingDelete && (
                    <div className="mt-2 rounded-lg bg-red-50/80 p-2.5 ring-1 ring-red-200 text-xs space-y-2">
                      <div className="font-medium text-red-900">
                        Delete &ldquo;{deck.name}&rdquo;?
                      </div>
                      {deck.cardCount > 0 && (
                        <label className="flex items-center gap-2 text-red-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={deleteWithCards}
                            onChange={(e) =>
                              setDeleteWithCards(e.target.checked)
                            }
                            className="rounded border-red-300 text-red-600"
                          />
                          <span>
                            Also permanently delete all {deck.cardCount} cards
                            in this deck (unchecked = keep cards unassigned)
                          </span>
                        </label>
                      )}
                      <div className="flex items-center gap-2 justify-end">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => confirmDelete(deck)}
                          disabled={deletingId === deck.id}
                          className="rounded-md bg-red-600 px-2.5 py-1 text-white font-medium hover:bg-red-700 disabled:opacity-50"
                        >
                          {deletingId === deck.id ? "Deleting..." : "Confirm Delete"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

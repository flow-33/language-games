"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import {
  Trash2,
  ArrowLeftRight,
  Plus,
  ChevronUp,
  ChevronDown,
  Search,
  Pencil,
  Check,
  X,
  FolderInput,
  SlidersHorizontal,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { PronunciationButton } from "@/components/PronunciationButton";
import { PosBadge } from "@/components/PosBadge";
import { withBasePath } from "@/lib/basePath";

type Card = {
  id: string;
  lang: string;
  front: string;
  back: string;
  deckId: string | null;
  ease: number;
  interval: number;
  repCount: number;
  due: string;
  mastery?: number; // 0.0 to 1.0
  perfectFrontToBack?: number;
  perfectBackToFront?: number;
  pos?: string | null;
  pronunciation?: string | null;
};

const TASHKEEL_AND_TATWEEL_RE =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u0640]/g;

function normalizeForSearch(s: string): string {
  return (s || "")
    .replace(TASHKEEL_AND_TATWEEL_RE, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ئ/g, "ي")
    .replace(/ؤ/g, "و")
    .toLowerCase()
    .trim();
}

function masteryBarColor(percent: number): string {
  if (percent < 10) return "#7f1d1d";
  if (percent < 20) return "#b91c1c";
  if (percent < 30) return "#f97373";
  if (percent < 40) return "#b45309";
  if (percent < 50) return "#d97706";
  if (percent < 60) return "#fbbf24";
  if (percent < 70) return "#facc15";
  if (percent < 80) return "#0f766e";
  if (percent < 90) return "#14b8a6";
  return "#22c55e";
}

type SortColumn = "front" | "back" | "deck" | "mastery" | null;
type SortDirection = "asc" | "desc";

export default function CardsTable({
  initialCards,
  decks,
}: {
  initialCards: Card[];
  decks: { id: string; name: string }[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [cards, setCards] = useState<Card[]>(initialCards);
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(100);

  // Single-row inline edit state
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inlineDraft, setInlineDraft] = useState<{
    front: string;
    back: string;
    deckId: string | null;
  }>({ front: "", back: "", deckId: null });
  const [inlineSaving, setInlineSaving] = useState(false);

  // Quick-add bar state
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickFront, setQuickFront] = useState("");
  const [quickBack, setQuickBack] = useState("");
  const [quickDeckId, setQuickDeckId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const quickFrontInputRef = useRef<HTMLInputElement>(null);

  // Bulk-edit power mode
  const [bulkEditing, setBulkEditing] = useState(false);
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  // Multi-select state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkMoveDeckId, setBulkMoveDeckId] = useState<string>("");
  const [bulkBusy, setBulkBusy] = useState(false);

  // Row quick actions & feedback
  const [deleting, setDeleting] = useState<string | null>(null);
  const [swapping, setSwapping] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );

  const [sortColumn, setSortColumn] = useState<SortColumn>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  const deckMap = useMemo(
    () => Object.fromEntries(decks.map((d) => [d.id, d.name])),
    [decks]
  );

  const defaultDeckId = useMemo(() => {
    const deckIdParam = searchParams.get("deckId");
    if (deckIdParam) {
      const deckIds = deckIdParam.split(",").filter(Boolean);
      if (deckIds.length > 0) return deckIds[0];
    }
    if (cards.length > 0 && cards[0].deckId) return cards[0].deckId;
    return null;
  }, [searchParams, cards]);

  useEffect(() => {
    // Keep cards that are waiting to be deleted hidden when the page data refreshes.
    const hidden = pendingDeleteRef.current?.ids ?? [];
    setCards(hidden.length ? initialCards.filter((c) => !hidden.includes(c.id)) : initialCards);
    setDirtyIds(new Set());
    setSelectedIds(new Set());
    setVisibleCount(100);
  }, [initialCards]);

  useEffect(() => {
    setQuickDeckId(defaultDeckId);
  }, [defaultDeckId]);

  useEffect(() => {
    setVisibleCount(100);
  }, [searchQuery]);

  function showToast(kind: "ok" | "err", text: string) {
    setToast({ kind, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 2600);
  }

  // Deleting waits a few seconds so it can be undone; the request is sent when the time is up,
  // when another delete starts, or when the page is closed.
  const UNDO_MS = 8000;
  const pendingDeleteRef = useRef<{ ids: string[]; cards: Card[]; timer: ReturnType<typeof setTimeout> } | null>(null);
  const [undo, setUndo] = useState<{ text: string; action: () => void } | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function offerUndo(text: string, action: () => void) {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndo({ text, action });
    undoTimerRef.current = setTimeout(() => setUndo(null), UNDO_MS);
  }

  function sendDelete(ids: string[], keepalive = false) {
    return fetch(withBasePath("/api/cards"), {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
      keepalive,
    });
  }

  function flushPendingDelete(keepalive = false) {
    const pending = pendingDeleteRef.current;
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingDeleteRef.current = null;
    sendDelete(pending.ids, keepalive)
      .then((r) => {
        if (!r.ok) throw new Error();
        if (!keepalive) router.refresh();
      })
      .catch(() => {
        if (keepalive) return;
        setCards((prev) => [...pending.cards, ...prev]);
        showToast("err", "Couldn't delete; the cards are back");
      });
  }

  useEffect(() => {
    const onHide = () => flushPendingDelete(true);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      flushPendingDelete(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function deleteWithUndo(ids: string[]) {
    flushPendingDelete();
    const removed = cards.filter((c) => ids.includes(c.id));
    if (removed.length === 0) return;
    setCards((prev) => prev.filter((c) => !ids.includes(c.id)));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
    const timer = setTimeout(() => flushPendingDelete(), UNDO_MS);
    pendingDeleteRef.current = { ids, cards: removed, timer };
    offerUndo(`Deleted ${removed.length === 1 ? `"${removed[0].front}"` : `${removed.length} cards`}`, () => {
      const pending = pendingDeleteRef.current;
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingDeleteRef.current = null;
      setCards((prev) => [...pending.cards, ...prev]);
    });
  }

  function mastery(c: Card) {
    if (c.mastery !== undefined && c.mastery !== null) {
      return c.mastery;
    }
    if (c.repCount === 0) return 0;
    const daysOverdue = Math.max(
      0,
      (Date.now() - new Date(c.due).getTime()) / 86400000
    );
    const freshness = Math.exp(-daysOverdue / Math.max(1, c.interval || 1));
    const base = Math.min(
      1,
      c.repCount / 10 +
        Math.max(0, (c.ease - 1.3) / 3) * 0.5 +
        c.interval / 60
    );
    return Math.max(0, Math.min(1, base * freshness));
  }

  const filteredCards = useMemo(() => {
    const q = normalizeForSearch(searchQuery);
    if (!q) return cards;
    return cards.filter((c) => {
      const deckName = deckMap[c.deckId || ""] || "";
      return (
        normalizeForSearch(c.front).includes(q) ||
        normalizeForSearch(c.back).includes(q) ||
        normalizeForSearch(deckName).includes(q)
      );
    });
  }, [cards, searchQuery, deckMap]);

  const sortedCards = useMemo(() => {
    if (!sortColumn) return filteredCards;
    return [...filteredCards].sort((a, b) => {
      let comparison = 0;
      switch (sortColumn) {
        case "front":
          comparison = a.front.localeCompare(b.front);
          break;
        case "back":
          comparison = a.back.localeCompare(b.back);
          break;
        case "deck":
          comparison = (deckMap[a.deckId || ""] || "").localeCompare(
            deckMap[b.deckId || ""] || ""
          );
          break;
        case "mastery":
          comparison = mastery(a) - mastery(b);
          break;
      }
      return sortDirection === "asc" ? comparison : -comparison;
    });
  }, [filteredCards, sortColumn, sortDirection, deckMap]);

  const visibleCards = useMemo(
    () => sortedCards.slice(0, visibleCount),
    [sortedCards, visibleCount]
  );

  function handleSort(column: SortColumn) {
    if (sortColumn === column) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  }

  // Inline single-row edit
  function startInlineEdit(card: Card) {
    if (bulkEditing) return;
    setInlineEditId(card.id);
    setInlineDraft({
      front: card.front,
      back: card.back,
      deckId: card.deckId,
    });
  }

  function cancelInlineEdit() {
    setInlineEditId(null);
  }

  async function saveInlineEdit(cardId: string) {
    const front = inlineDraft.front.trim();
    const back = inlineDraft.back.trim();
    if (!front || !back) {
      showToast("err", "Front and back cannot be empty.");
      return;
    }

    setInlineSaving(true);
    try {
      const res = await fetch(withBasePath("/api/cards"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: cardId,
          front,
          back,
          deckId: inlineDraft.deckId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("err", data?.error || "Failed to save card.");
        return;
      }
      setCards((prev) =>
        prev.map((c) =>
          c.id === cardId
            ? { ...c, front, back, deckId: inlineDraft.deckId }
            : c
        )
      );
      setInlineEditId(null);
      showToast("ok", "Saved");
      router.refresh();
    } catch {
      showToast("err", "Network error saving card.");
    } finally {
      setInlineSaving(false);
    }
  }

  // Bulk-edit power mode
  function updateBulkField(cardId: string, patch: Partial<Card>) {
    setCards((prev) =>
      prev.map((c) => (c.id === cardId ? { ...c, ...patch } : c))
    );
    setDirtyIds((prev) => {
      const next = new Set(prev);
      next.add(cardId);
      return next;
    });
  }

  async function saveBulkDirty() {
    if (dirtyIds.size === 0) {
      setBulkEditing(false);
      return;
    }
    setSaving(true);
    try {
      const updates = cards
        .filter((c) => dirtyIds.has(c.id))
        .map(({ id, front, back, deckId }) => ({
          id,
          front: front.trim(),
          back: back.trim(),
          deckId,
        }));

      const r = await fetch(withBasePath("/api/cards/bulk"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        showToast("err", data?.error || "Failed to save changes.");
        return;
      }
      setDirtyIds(new Set());
      setBulkEditing(false);
      showToast("ok", `Saved ${updates.length} change(s)`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  function deleteCard(cardId: string) {
    deleteWithUndo([cardId]);
  }

  async function swapCard(cardId: string) {
    const card = cards.find((c) => c.id === cardId);
    if (!card) return;
    const conflict = cards.find(
      (c) =>
        c.id !== cardId &&
        c.deckId === card.deckId &&
        c.lang === card.lang &&
        c.front === card.back
    );
    if (conflict) {
      showToast("err", "Cannot swap: duplicate front in the same deck.");
      return;
    }

    setSwapping(cardId);
    try {
      const r = await fetch(withBasePath("/api/cards"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: cardId,
          front: card.back,
          back: card.front,
        }),
      });
      if (!r.ok) throw new Error("Failed");
      setCards((prev) =>
        prev.map((c) =>
          c.id === cardId ? { ...c, front: c.back, back: c.front } : c
        )
      );
      showToast("ok", "Swapped front & back");
      router.refresh();
    } catch {
      showToast("err", "Failed to swap card");
    } finally {
      setSwapping(null);
    }
  }

  async function addQuickCard() {
    if (!quickFront.trim() || !quickBack.trim()) {
      showToast("err", "Fill in both front and back.");
      return;
    }
    setAdding(true);
    try {
      const lang = searchParams.get("lang") || cards[0]?.lang || "ar";
      const deckIds = quickDeckId ? [quickDeckId] : undefined;
      const r = await fetch(withBasePath("/api/cards"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lang,
          front: quickFront.trim(),
          back: quickBack.trim(),
          deckIds,
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        showToast("err", data?.error || "Failed to add card.");
        return;
      }
      const created: Card = {
        ...data,
        due: data.due || new Date().toISOString(),
        mastery: data.mastery ?? 0,
      };
      setCards((prev) => [created, ...prev]);
      setQuickFront("");
      setQuickBack("");
      showToast("ok", "Added card");
      router.refresh();
      quickFrontInputRef.current?.focus();
    } catch {
      showToast("err", "Failed to add card.");
    } finally {
      setAdding(false);
    }
  }

  // Multi-select helpers
  const visibleIds = useMemo(() => visibleCards.map((c) => c.id), [visibleCards]);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  function toggleSelectAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  }

  function toggleSelectOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function bulkMoveSelected() {
    if (selectedIds.size === 0 || !bulkMoveDeckId) return;
    const targetDeckId = bulkMoveDeckId === "__none__" ? null : bulkMoveDeckId;
    setBulkBusy(true);
    try {
      const updates = Array.from(selectedIds).map((id) => ({
        id,
        deckId: targetDeckId,
      }));
      const r = await fetch(withBasePath("/api/cards/bulk"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        showToast("err", data?.error || "Failed to move cards.");
        return;
      }
      setCards((prev) =>
        prev.map((c) =>
          selectedIds.has(c.id) ? { ...c, deckId: targetDeckId } : c
        )
      );
      showToast("ok", `Moved ${selectedIds.size} card(s)`);
      setSelectedIds(new Set());
      setBulkMoveDeckId("");
      router.refresh();
    } finally {
      setBulkBusy(false);
    }
  }

  async function bulkSwapSelected() {
    if (selectedIds.size === 0) return;
    const selectedCards = cards.filter((c) => selectedIds.has(c.id));

    setBulkBusy(true);
    try {
      const updates = selectedCards.map((c) => ({
        id: c.id,
        front: c.back,
        back: c.front,
      }));
      const r = await fetch(withBasePath("/api/cards/bulk"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        showToast("err", data?.error || "Failed to swap cards.");
        return;
      }
      setCards((prev) =>
        prev.map((c) =>
          selectedIds.has(c.id) ? { ...c, front: c.back, back: c.front } : c
        )
      );
      setSelectedIds(new Set());
      offerUndo(`Swapped ${selectedCards.length} card(s)`, async () => {
        const back = selectedCards.map((c) => ({ id: c.id, front: c.front, back: c.back }));
        const res = await fetch(withBasePath("/api/cards/bulk"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ updates: back }),
        });
        if (res.ok) {
          const orig = new Map(selectedCards.map((c) => [c.id, c]));
          setCards((prev) => prev.map((c) => (orig.has(c.id) ? { ...c, front: orig.get(c.id)!.front, back: orig.get(c.id)!.back } : c)));
          router.refresh();
        } else showToast("err", "Couldn't undo the swap");
      });
      router.refresh();
    } finally {
      setBulkBusy(false);
    }
  }

  function bulkDeleteSelected() {
    if (selectedIds.size === 0) return;
    deleteWithUndo(Array.from(selectedIds));
  }

  return (
    <div className="rounded-2xl bg-white/90 shadow-sm ring-1 ring-slate-100 overflow-hidden">
      {/* Top Toolbar: Search + Quick Add + Bulk Edit */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
        <div className="flex items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search words (Arabic without tashkeel, English, deck)..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-9 pr-8 py-1.5 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <span className="text-xs text-slate-500 whitespace-nowrap">
            {searchQuery
              ? `Showing ${filteredCards.length} of ${cards.length}`
              : `${cards.length} cards`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {toast && (
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                toast.kind === "ok"
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : "bg-red-50 text-red-700 ring-1 ring-red-200"
              }`}
            >
              {toast.text}
            </span>
          )}

          {!bulkEditing ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setQuickAddOpen((v) => !v);
                  setTimeout(() => quickFrontInputRef.current?.focus(), 40);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  quickAddOpen
                    ? "border-sky-300 bg-sky-50 text-sky-800"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                Quick Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setInlineEditId(null);
                  setBulkEditing(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                title="Edit multiple visible rows at once"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                Bulk Edit
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setCards(initialCards);
                  setDirtyIds(new Set());
                  setBulkEditing(false);
                }}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveBulkDirty}
                disabled={saving}
                className="rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
              >
                {saving
                  ? "Saving..."
                  : dirtyIds.size > 0
                  ? `Save ${dirtyIds.size} change${dirtyIds.size === 1 ? "" : "s"}`
                  : "Done"}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Collapsible Top Quick-Add Bar */}
      {quickAddOpen && (
        <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center gap-2">
          <input
            ref={quickFrontInputRef}
            type="text"
            dir="auto"
            value={quickFront}
            onChange={(e) => setQuickFront(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addQuickCard();
              } else if (e.key === "Escape") {
                setQuickAddOpen(false);
              }
            }}
            placeholder="Front (word / phrase)"
            className="flex-1 min-w-[180px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30"
          />
          <input
            type="text"
            dir="auto"
            value={quickBack}
            onChange={(e) => setQuickBack(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addQuickCard();
              } else if (e.key === "Escape") {
                setQuickAddOpen(false);
              }
            }}
            placeholder="Back (translation)"
            className="flex-1 min-w-[180px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30"
          />
          <select
            value={quickDeckId ?? ""}
            onChange={(e) => setQuickDeckId(e.target.value || null)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm max-w-[200px]"
          >
            <option value="">No deck</option>
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={addQuickCard}
            disabled={adding || !quickFront.trim() || !quickBack.trim()}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {adding ? "Adding..." : "Add"}
          </button>
        </div>
      )}

      {/* Multi-select Bulk Actions Bar */}
      {selectedIds.size > 0 && (
        <div className="px-4 py-2.5 bg-sky-50 border-b border-sky-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-sky-900">
            {selectedIds.size} card{selectedIds.size === 1 ? "" : "s"} selected
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <select
                value={bulkMoveDeckId}
                onChange={(e) => setBulkMoveDeckId(e.target.value)}
                className="rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-xs text-slate-700"
              >
                <option value="">Move to deck...</option>
                <option value="__none__">Unassign (no deck)</option>
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={bulkMoveSelected}
                disabled={bulkBusy || !bulkMoveDeckId}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50"
              >
                <FolderInput className="w-3.5 h-3.5" />
                Move
              </button>
            </div>

            <button
              type="button"
              onClick={bulkSwapSelected}
              disabled={bulkBusy}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Swap
            </button>

            <button
              type="button"
              onClick={bulkDeleteSelected}
              disabled={bulkBusy}
              className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>

            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-xs text-sky-700 hover:text-sky-900 px-2 py-1"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      {/* On phones the table turns into a stacked list (one card per row block). */}
      <div className="md:overflow-x-auto">
        <table className="min-w-full text-sm table-fixed max-md:block">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wide max-md:hidden">
            <tr>
              <th className="px-3 py-2.5 w-10 text-center">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                  aria-label="Select all visible cards"
                />
              </th>
              <th
                className="px-3 py-2.5 text-left w-[30%] cursor-pointer hover:bg-slate-100 select-none"
                onClick={() => handleSort("front")}
              >
                <div className="flex items-center gap-1">
                  Front
                  {sortColumn === "front" &&
                    (sortDirection === "asc" ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ))}
                </div>
              </th>
              <th
                className="px-3 py-2.5 text-left w-[30%] cursor-pointer hover:bg-slate-100 select-none"
                onClick={() => handleSort("back")}
              >
                <div className="flex items-center gap-1">
                  Back
                  {sortColumn === "back" &&
                    (sortDirection === "asc" ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ))}
                </div>
              </th>
              <th
                className="px-3 py-2.5 text-left w-[16%] cursor-pointer hover:bg-slate-100 select-none"
                onClick={() => handleSort("deck")}
              >
                <div className="flex items-center gap-1">
                  Deck
                  {sortColumn === "deck" &&
                    (sortDirection === "asc" ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ))}
                </div>
              </th>
              <th
                className="px-3 py-2.5 text-left w-[12%] cursor-pointer hover:bg-slate-100 select-none"
                onClick={() => handleSort("mastery")}
              >
                <div className="flex items-center gap-1">
                  Mastery
                  {sortColumn === "mastery" &&
                    (sortDirection === "asc" ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ))}
                </div>
              </th>
              <th className="px-3 py-2.5 text-right w-[10%]">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 max-md:block">
            {visibleCards.map((c) => {
              const isRowInlineEditing = inlineEditId === c.id;
              const isSelected = selectedIds.has(c.id);
              const isDirty = dirtyIds.has(c.id);
              const m = mastery(c);
              const mPercent = Math.round(m * 100);

              return (
                <tr
                  key={c.id}
                  onDoubleClick={() => {
                    if (!bulkEditing && !isRowInlineEditing) {
                      startInlineEdit(c);
                    }
                  }}
                  className={`group transition-colors align-top max-md:relative max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:pl-10 max-md:pr-2 max-md:py-2 ${
                    isRowInlineEditing
                      ? "bg-sky-50/60"
                      : isSelected
                      ? "bg-sky-50/40"
                      : isDirty
                      ? "bg-amber-50/40"
                      : "hover:bg-slate-50/80"
                  }`}
                >
                  <td className="px-3 py-2.5 text-center align-top max-md:absolute max-md:left-0 max-md:top-2 max-md:p-2">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectOne(c.id)}
                      className="mt-1 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                      aria-label={`Select ${c.front}`}
                    />
                  </td>

                  {/* Front */}
                  <td className="px-3 py-2.5 font-medium align-top max-md:block max-md:w-full max-md:p-0 max-md:pt-1 max-md:text-base">
                    {isRowInlineEditing ? (
                      <input
                        type="text"
                        dir="auto"
                        value={inlineDraft.front}
                        onChange={(e) =>
                          setInlineDraft((d) => ({ ...d, front: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveInlineEdit(c.id);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            cancelInlineEdit();
                          }
                        }}
                        autoFocus
                        className="w-full rounded-lg border border-sky-400 bg-white px-2.5 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                      />
                    ) : bulkEditing ? (
                      <textarea
                        dir="auto"
                        className="w-full rounded-lg border-slate-300 text-sm leading-snug min-h-[2.25rem]"
                        value={c.front}
                        onChange={(e) =>
                          updateBulkField(c.id, { front: e.target.value })
                        }
                      />
                    ) : (
                      <div className="flex items-start gap-1.5">
                        <span className="flex-1 min-w-0">
                          <span dir="auto" className="text-slate-900 break-words">
                            {c.front}
                          </span>
                          {(c.pos || c.pronunciation) && (
                            <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                              <PosBadge pos={c.pos} />
                              {c.pronunciation && (
                                <span className="text-xs font-normal italic text-slate-500">{c.pronunciation}</span>
                              )}
                            </span>
                          )}
                        </span>
                        <PronunciationButton text={c.front} lang={c.lang} />
                      </div>
                    )}
                  </td>

                  {/* Back */}
                  <td className="px-3 py-2.5 align-top max-md:block max-md:w-full max-md:p-0">
                    {isRowInlineEditing ? (
                      <input
                        type="text"
                        dir="auto"
                        value={inlineDraft.back}
                        onChange={(e) =>
                          setInlineDraft((d) => ({ ...d, back: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveInlineEdit(c.id);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            cancelInlineEdit();
                          }
                        }}
                        className="w-full rounded-lg border border-sky-400 bg-white px-2.5 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                      />
                    ) : bulkEditing ? (
                      <textarea
                        dir="auto"
                        className="w-full rounded-lg border-slate-300 text-sm leading-snug min-h-[2.25rem]"
                        value={c.back}
                        onChange={(e) =>
                          updateBulkField(c.id, { back: e.target.value })
                        }
                      />
                    ) : (
                      <div className="flex items-start gap-1.5">
                        <span
                          dir="auto"
                          className="flex-1 text-slate-700 break-words"
                        >
                          {c.back}
                        </span>
                        <PronunciationButton text={c.back} lang="en" />
                      </div>
                    )}
                  </td>

                  {/* Deck */}
                  <td className="px-3 py-2.5 align-top max-md:block max-md:p-0 max-md:pt-1 max-md:max-w-[50%]">
                    {isRowInlineEditing ? (
                      <select
                        value={inlineDraft.deckId ?? ""}
                        onChange={(e) =>
                          setInlineDraft((d) => ({
                            ...d,
                            deckId: e.target.value || null,
                          }))
                        }
                        className="w-full rounded-lg border border-sky-400 bg-white px-2 py-1 text-sm"
                      >
                        <option value="">No deck</option>
                        {decks.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    ) : bulkEditing ? (
                      <select
                        className="w-full rounded-lg border-slate-300 text-sm"
                        value={c.deckId ?? ""}
                        onChange={(e) =>
                          updateBulkField(c.id, {
                            deckId: e.target.value || null,
                          })
                        }
                      >
                        <option value="">No deck</option>
                        {decks.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs text-slate-600">
                        {deckMap[c.deckId || ""] || "–"}
                      </span>
                    )}
                  </td>

                  {/* Mastery */}
                  <td className="px-3 py-2.5 align-top max-md:block max-md:p-0 max-md:pt-1 max-md:w-20">
                    <div className="text-xs text-slate-500 mb-1 tabular-nums">
                      {mPercent}%
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100">
                      <div
                        className="h-1.5 rounded-full"
                        style={{
                          width: `${mPercent}%`,
                          backgroundColor: masteryBarColor(mPercent),
                        }}
                      />
                    </div>
                  </td>

                  {/* Actions */}
                  <td className="px-3 py-2.5 text-right align-top max-md:block max-md:p-0 max-md:ml-auto">
                    {isRowInlineEditing ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => saveInlineEdit(c.id)}
                          disabled={inlineSaving}
                          className="p-1.5 max-md:p-2.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                          title="Save (Enter)"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={cancelInlineEdit}
                          className="p-1.5 max-md:p-2.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                          title="Cancel (Esc)"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1 opacity-40 max-md:opacity-100 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        {!bulkEditing && (
                          <button
                            type="button"
                            onClick={() => startInlineEdit(c)}
                            className="p-1.5 max-md:p-2.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/70"
                            title="Edit card"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => swapCard(c.id)}
                          disabled={swapping === c.id}
                          className="p-1.5 max-md:p-2.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-50"
                          title="Swap front and back"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCard(c.id)}
                          disabled={deleting === c.id}
                          className="p-1.5 max-md:p-2.5 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-50 disabled:opacity-50"
                          title="Delete card"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}

            {sortedCards.length === 0 && (
              <tr className="max-md:block">
                <td
                  className="px-4 py-10 text-center text-sm text-slate-500"
                  colSpan={6}
                >
                  {searchQuery
                    ? `No cards match "${searchQuery}".`
                    : "No cards found."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {undo && (
        <div
          role="status"
          className="fixed z-40 left-1/2 -translate-x-1/2 bottom-24 md:bottom-6 flex items-center gap-4 rounded-xl bg-slate-900 text-white pl-4 pr-2 py-2 shadow-xl text-sm max-w-[calc(100vw-2rem)]"
        >
          <span className="truncate">{undo.text}</span>
          <button
            type="button"
            className="rounded-lg px-3 py-1.5 font-semibold text-amber-300 hover:bg-white/10 min-h-[36px]"
            onClick={() => {
              undo.action();
              setUndo(null);
            }}
          >
            Undo
          </button>
        </div>
      )}

      {/* Pagination Footer */}
      {sortedCards.length > visibleCount && (
        <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between gap-3 text-xs text-slate-600">
          <span>
            Showing {visibleCards.length} of {sortedCards.length} cards
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVisibleCount((v) => v + 100)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              Show more (+100)
            </button>
            <button
              type="button"
              onClick={() => setVisibleCount(sortedCards.length)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              Show all ({sortedCards.length})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

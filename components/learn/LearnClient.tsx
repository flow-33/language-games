"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Volume2,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Shuffle,
  Eye,
  EyeOff,
  CheckCircle2,
  Sparkles,
  Layers,
  Grid2X2,
  ListFilter,
  Undo2,
  Play,
} from "lucide-react";
import { DeckFilter } from "@/components/DeckFilter";
import { PairMatchBoard, LearnCard } from "@/components/learn/PairMatchBoard";
import { speakText, stopSpeaking, stripTashkeel } from "@/lib/speak";

type LearnMode = "batch" | "match" | "triage";
type ScopeFilter = "low" | "unseen" | "all";

function shuffleCopy<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function formatDuration(ms: number): string {
  const secs = Math.max(1, Math.round(ms / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}m ${rem}s`;
}

export function LearnClient({
  cards,
  decks,
  lang,
  initialMode = "batch",
}: {
  cards: LearnCard[];
  decks: { id: string; name: string; lang: string; cardCount: number }[];
  lang?: string;
  initialMode?: LearnMode;
}) {
  const searchParams = useSearchParams();
  const deckIdParam = searchParams.get("deckId");

  const [mode, setMode] = useState<LearnMode>(initialMode);
  const [scope, setScope] = useState<ScopeFilter>(() => {
    const hasLow = cards.some((c) => (c.mastery ?? 0) < 0.3);
    return hasLow ? "low" : "all";
  });
  const [autoPlayAudio, setAutoPlayAudio] = useState(true);
  const [showTashkeel, setShowTashkeel] = useState(true);
  const [triagedIds, setTriagedIds] = useState<string[] | null>(null);

  // Scope counts
  const lowCount = useMemo(
    () => cards.filter((c) => (c.mastery ?? 0) < 0.3).length,
    [cards]
  );
  const unseenCount = useMemo(
    () => cards.filter((c) => c.repCount === 0 && (c.mastery ?? 0) === 0).length,
    [cards]
  );

  // Auto-fallback scope if cards change and selected scope becomes empty
  useEffect(() => {
    setTriagedIds(null);
    if (scope === "low" && lowCount === 0 && cards.length > 0) {
      setScope("all");
    } else if (scope === "unseen" && unseenCount === 0 && cards.length > 0) {
      setScope(lowCount > 0 ? "low" : "all");
    }
  }, [cards, lowCount, unseenCount]);

  const scopedPool = useMemo(() => {
    if (scope === "unseen") {
      return cards.filter((c) => c.repCount === 0 && (c.mastery ?? 0) === 0);
    }
    if (scope === "low") {
      return cards.filter((c) => (c.mastery ?? 0) < 0.3);
    }
    return cards;
  }, [cards, scope]);

  const activePool = useMemo(() => {
    if (!triagedIds) return scopedPool;
    const idSet = new Set(triagedIds);
    return cards.filter((c) => idSet.has(c.id));
  }, [triagedIds, scopedPool, cards]);

  const hasArabic = useMemo(
    () => lang === "ar" || cards.some((c) => c.lang === "ar"),
    [lang, cards]
  );

  const practiceHref = useMemo(() => {
    const params = new URLSearchParams();
    if (lang) params.set("lang", lang);
    if (deckIdParam) params.set("deckId", deckIdParam);
    const qs = params.toString();
    return qs ? `/practice?${qs}` : "/practice";
  }, [lang, deckIdParam]);

  // ---------------- Mode 1: Micro-Batch ----------------
  const [batchSize, setBatchSize] = useState<5 | 7>(5);
  const [batchIndex, setBatchIndex] = useState(0);
  const [batchPhase, setBatchPhase] = useState<"expose" | "match" | "done">(
    "expose"
  );
  const [exposeIndex, setExposeIndex] = useState(0);
  const [blurTranslation, setBlurTranslation] = useState(false);
  const [translationPeeked, setTranslationPeeked] = useState(false);
  const [batchResult, setBatchResult] = useState<{
    elapsedMs: number;
    mistakes: number;
  } | null>(null);

  const totalBatches = Math.max(1, Math.ceil(activePool.length / batchSize));
  const safeBatchIndex = Math.min(batchIndex, totalBatches - 1);
  const currentBatch = useMemo(() => {
    const start = safeBatchIndex * batchSize;
    return activePool.slice(start, start + batchSize);
  }, [activePool, safeBatchIndex, batchSize]);

  const currentExposeCard = currentBatch[exposeIndex] || null;

  // Reset batch progress when pool or batchSize changes
  useEffect(() => {
    setBatchIndex(0);
    setBatchPhase("expose");
    setExposeIndex(0);
    setBatchResult(null);
    setTranslationPeeked(false);
  }, [activePool, batchSize]);

  // Auto-play audio in Micro-Batch Expose
  useEffect(() => {
    if (
      mode === "batch" &&
      batchPhase === "expose" &&
      autoPlayAudio &&
      currentExposeCard
    ) {
      speakText(currentExposeCard.front, currentExposeCard.lang);
    }
    setTranslationPeeked(false);
  }, [mode, batchPhase, exposeIndex, safeBatchIndex, currentExposeCard?.id, autoPlayAudio]);

  // ---------------- Mode 2: Standalone Pair Match ----------------
  const [matchBoardSize, setMatchBoardSize] = useState<5 | 8>(5);
  const [shuffledDeck, setShuffledDeck] = useState<LearnCard[]>([]);
  const [matchCursor, setMatchCursor] = useState(0);
  const [matchRound, setMatchRound] = useState(1);
  const [matchBoardKey, setMatchBoardKey] = useState(0);
  const [matchResult, setMatchResult] = useState<{
    elapsedMs: number;
    mistakes: number;
  } | null>(null);

  const rebuildMatchDeck = useCallback((pool: LearnCard[]) => {
    setShuffledDeck(shuffleCopy(pool));
    setMatchCursor(0);
    setMatchRound(1);
    setMatchResult(null);
    setMatchBoardKey((k) => k + 1);
  }, []);

  useEffect(() => {
    rebuildMatchDeck(activePool);
  }, [activePool, matchBoardSize, rebuildMatchDeck]);

  const currentMatchCards = useMemo(() => {
    if (shuffledDeck.length === 0) return [];
    const size = Math.min(matchBoardSize, shuffledDeck.length);
    const slice = shuffledDeck.slice(matchCursor, matchCursor + size);
    if (slice.length < size && shuffledDeck.length >= size) {
      return [
        ...slice,
        ...shuffledDeck.slice(0, size - slice.length),
      ];
    }
    return slice;
  }, [shuffledDeck, matchCursor, matchBoardSize]);

  function nextMatchRound() {
    if (shuffledDeck.length === 0) return;
    const size = Math.min(matchBoardSize, shuffledDeck.length);
    const nextPos = matchCursor + size;
    if (nextPos >= shuffledDeck.length) {
      setShuffledDeck(shuffleCopy(activePool));
      setMatchCursor(0);
    } else {
      setMatchCursor(nextPos);
    }
    setMatchRound((r) => r + 1);
    setMatchResult(null);
    setMatchBoardKey((k) => k + 1);
  }

  function replayMatchRound() {
    setMatchResult(null);
    setMatchBoardKey((k) => k + 1);
  }

  // ---------------- Mode 3: Quick Triage ----------------
  const [triageIndex, setTriageIndex] = useState(0);
  const [triageToLearn, setTriageToLearn] = useState<string[]>([]);
  const [triageKnown, setTriageKnown] = useState<string[]>([]);
  const [triageHistory, setTriageHistory] = useState<
    Array<{ id: string; decision: "learn" | "know" }>
  >([]);
  const [triagePeeked, setTriagePeeked] = useState(false);

  useEffect(() => {
    setTriageIndex(0);
    setTriageToLearn([]);
    setTriageKnown([]);
    setTriageHistory([]);
    setTriagePeeked(false);
  }, [scopedPool]);

  const currentTriageCard = scopedPool[triageIndex] || null;
  const triageDone = triageIndex >= scopedPool.length;

  useEffect(() => {
    if (mode === "triage" && !triageDone && autoPlayAudio && currentTriageCard) {
      speakText(currentTriageCard.front, currentTriageCard.lang);
    }
    setTriagePeeked(false);
  }, [mode, triageIndex, triageDone, currentTriageCard?.id, autoPlayAudio]);

  const handleTriageDecision = useCallback(
    (decision: "learn" | "know") => {
      if (!currentTriageCard) return;
      if (decision === "learn") {
        setTriageToLearn((prev) => [...prev, currentTriageCard.id]);
      } else {
        setTriageKnown((prev) => [...prev, currentTriageCard.id]);
      }
      setTriageHistory((prev) => [
        ...prev,
        { id: currentTriageCard.id, decision },
      ]);
      setTriageIndex((i) => i + 1);
    },
    [currentTriageCard]
  );

  const handleTriageUndo = useCallback(() => {
    if (triageHistory.length === 0) return;
    const last = triageHistory[triageHistory.length - 1];
    setTriageHistory((prev) => prev.slice(0, -1));
    if (last.decision === "learn") {
      setTriageToLearn((prev) => prev.slice(0, -1));
    } else {
      setTriageKnown((prev) => prev.slice(0, -1));
    }
    setTriageIndex((i) => Math.max(0, i - 1));
  }, [triageHistory]);

  function launchFromTriage(targetMode: "batch" | "match") {
    if (triageToLearn.length === 0) return;
    setTriagedIds(triageToLearn);
    setMode(targetMode);
  }

  // Stop audio on unmount or mode switch
  useEffect(() => {
    stopSpeaking();
    return () => stopSpeaking();
  }, [mode]);

  // Keyboard shortcuts (guarded against inputs)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (mode === "batch" && batchPhase === "expose" && currentExposeCard) {
        if (e.key === "ArrowRight" || e.key === "Enter") {
          e.preventDefault();
          if (exposeIndex < currentBatch.length - 1) {
            setExposeIndex((i) => i + 1);
          } else {
            setBatchPhase("match");
          }
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          if (exposeIndex > 0) setExposeIndex((i) => i - 1);
        } else if (e.key === " ") {
          e.preventDefault();
          if (blurTranslation) {
            setTranslationPeeked((v) => !v);
          } else {
            setBlurTranslation(true);
            setTranslationPeeked(false);
          }
        } else if (e.key === "r" || e.key === "R") {
          e.preventDefault();
          speakText(currentExposeCard.front, currentExposeCard.lang);
        }
      } else if (mode === "triage" && !triageDone && currentTriageCard) {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          handleTriageDecision("learn");
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          handleTriageDecision("know");
        } else if (e.key === " ") {
          e.preventDefault();
          setTriagePeeked((v) => !v);
        } else if (e.key === "r" || e.key === "R") {
          e.preventDefault();
          speakText(currentTriageCard.front, currentTriageCard.lang);
        } else if (e.key === "z" || e.key === "Z") {
          e.preventDefault();
          handleTriageUndo();
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    mode,
    batchPhase,
    currentExposeCard,
    exposeIndex,
    currentBatch.length,
    blurTranslation,
    triageDone,
    currentTriageCard,
    handleTriageDecision,
    handleTriageUndo,
  ]);

  const formatFront = (card: LearnCard) =>
    !showTashkeel && card.lang === "ar" ? stripTashkeel(card.front) : card.front;

  return (
    <div className="grid gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Learn Mode
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {activePool.length} {activePool.length === 1 ? "card" : "cards"}{" "}
            ready for low-pressure exposure before graded Practice
          </p>
        </div>
        <Link
          href={practiceHref}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-slate-800 transition-colors"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Go to Practice
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Controls Toolbar */}
      <div className="rounded-2xl bg-white/90 p-3.5 shadow-sm ring-1 ring-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <DeckFilter decks={decks} lang={lang} />

          {/* Scope Filter Pills */}
          <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setTriagedIds(null);
                setScope("low");
              }}
              className={`px-2.5 py-1.5 rounded-md transition-colors ${
                scope === "low" && !triagedIds
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Unseen &amp; Low ({lowCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setTriagedIds(null);
                setScope("unseen");
              }}
              className={`px-2.5 py-1.5 rounded-md transition-colors ${
                scope === "unseen" && !triagedIds
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Unseen ({unseenCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setTriagedIds(null);
                setScope("all");
              }}
              className={`px-2.5 py-1.5 rounded-md transition-colors ${
                scope === "all" && !triagedIds
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All ({cards.length})
            </button>
          </div>
        </div>

        {/* Audio & Tashkeel Toggles */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoPlayAudio((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              autoPlayAudio
                ? "border-sky-200 bg-sky-50 text-sky-800"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
            title="Automatically pronounce Arabic/target words"
          >
            <Volume2 className="w-3.5 h-3.5" />
            Auto-Audio: {autoPlayAudio ? "On" : "Off"}
          </button>

          {hasArabic && (
            <button
              type="button"
              onClick={() => setShowTashkeel((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                showTashkeel
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
              title="Show or hide Arabic vowel diacritics (tashkeel)"
            >
              {showTashkeel ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" />
              )}
              Tashkeel: {showTashkeel ? "On" : "Off"}
            </button>
          )}
        </div>
      </div>

      {/* 3-Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-xl bg-slate-200/70 p-1 text-xs sm:text-sm font-medium">
          <button
            type="button"
            onClick={() => setMode("batch")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition-all ${
              mode === "batch"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Layers className="w-4 h-4 text-sky-600" />
            Micro-Batch
          </button>
          <button
            type="button"
            onClick={() => setMode("match")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition-all ${
              mode === "match"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Grid2X2 className="w-4 h-4 text-emerald-600" />
            Pair Match
          </button>
          <button
            type="button"
            onClick={() => setMode("triage")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition-all ${
              mode === "triage"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ListFilter className="w-4 h-4 text-amber-600" />
            Quick Triage
          </button>
        </div>

        {triagedIds && (
          <div className="inline-flex items-center gap-2 rounded-full bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800 ring-1 ring-sky-200">
            <Sparkles className="w-3.5 h-3.5 text-sky-600" />
            <span>Focusing on {triagedIds.length} triaged words</span>
            <button
              type="button"
              onClick={() => setTriagedIds(null)}
              className="underline hover:text-sky-950 ml-1"
            >
              Use full deck
            </button>
          </div>
        )}
      </div>

      {/* Empty State */}
      {activePool.length === 0 ? (
        <div className="rounded-2xl bg-white/90 p-10 text-center shadow-sm ring-1 ring-slate-100 space-y-3">
          <p className="text-sm font-medium text-slate-700">
            No cards match this filter.
          </p>
          <p className="text-xs text-slate-500">
            Try switching the scope to &ldquo;All&rdquo; or picking another deck above.
          </p>
          {scope !== "all" && cards.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTriagedIds(null);
                setScope("all");
              }}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Show All {cards.length} Cards
            </button>
          )}
        </div>
      ) : (
        <>
          {/* ==================== MODE 1: MICRO-BATCH ==================== */}
          {mode === "batch" && (
            <div className="rounded-2xl bg-white/95 p-5 sm:p-6 shadow-sm ring-1 ring-slate-100 space-y-5">
              {/* Batch Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700 ring-1 ring-sky-200">
                    Batch {safeBatchIndex + 1} of {totalBatches}
                  </span>
                  <span className="text-xs text-slate-500">
                    {batchPhase === "expose"
                      ? `Introduce (${exposeIndex + 1}/${currentBatch.length})`
                      : batchPhase === "match"
                      ? `Match these ${currentBatch.length} words`
                      : "Batch Complete"}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500">Batch size:</span>
                  {([5, 7] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setBatchSize(sz)}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                        batchSize === sz
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              {/* Phase A: Expose */}
              {batchPhase === "expose" && currentExposeCard && (
                <div className="space-y-5">
                  {/* Stepper dots */}
                  <div className="flex items-center justify-center gap-2">
                    {currentBatch.map((c, idx) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setExposeIndex(idx)}
                        className={`h-2.5 rounded-full transition-all ${
                          idx === exposeIndex
                            ? "w-8 bg-sky-600"
                            : idx < exposeIndex
                            ? "w-2.5 bg-sky-300"
                            : "w-2.5 bg-slate-200 hover:bg-slate-300"
                        }`}
                        title={`Word ${idx + 1}: ${c.front}`}
                      />
                    ))}
                  </div>

                  {/* Exposure Card */}
                  <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-50/70 to-white p-6 sm:p-8 text-center space-y-5 shadow-xs">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>{currentExposeCard.deckName || "No deck"}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setBlurTranslation((v) => !v);
                          setTranslationPeeked(false);
                        }}
                        className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"
                      >
                        {blurTranslation ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        {blurTranslation ? "Blurred (Space)" : "Blur translation"}
                      </button>
                    </div>

                    <div className="py-2 space-y-3">
                      <div
                        dir="auto"
                        className={`font-bold text-slate-900 leading-relaxed ${
                          currentExposeCard.lang === "ar"
                            ? "text-3xl sm:text-4xl"
                            : "text-2xl sm:text-3xl"
                        }`}
                      >
                        {formatFront(currentExposeCard)}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          speakText(
                            currentExposeCard.front,
                            currentExposeCard.lang
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100 ring-1 ring-sky-200 transition-colors"
                      >
                        <Volume2 className="w-4 h-4" />
                        Listen (R)
                      </button>
                    </div>

                    <div
                      onClick={() => {
                        if (blurTranslation) setTranslationPeeked((v) => !v);
                      }}
                      className={`rounded-xl bg-slate-100/80 px-4 py-3.5 transition-all ${
                        blurTranslation && !translationPeeked
                          ? "cursor-pointer select-none"
                          : ""
                      }`}
                    >
                      <div
                        dir="auto"
                        className={`text-base sm:text-lg font-medium text-slate-800 transition-all ${
                          blurTranslation && !translationPeeked
                            ? "blur-sm opacity-40"
                            : ""
                        }`}
                      >
                        {currentExposeCard.back}
                      </div>
                      {blurTranslation && !translationPeeked && (
                        <div className="text-[11px] text-slate-400 mt-1">
                          Click or press Space to peek
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Expose Controls */}
                  <div className="flex items-center justify-between gap-3 max-w-xl mx-auto">
                    <button
                      type="button"
                      disabled={exposeIndex === 0}
                      onClick={() => setExposeIndex((i) => Math.max(0, i - 1))}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Previous
                    </button>

                    {exposeIndex < currentBatch.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => setExposeIndex((i) => i + 1)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800"
                      >
                        Next Word
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setBatchPhase("match")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-5 py-2 text-sm font-medium text-white hover:bg-sky-800 shadow-sm"
                      >
                        Match These {currentBatch.length} Words
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Phase B: Match */}
              {batchPhase === "match" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">
                      Tap each word and its matching English meaning. Clicking an Arabic tile plays its audio.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setBatchPhase("expose");
                        setExposeIndex(0);
                      }}
                      className="text-xs font-medium text-sky-700 hover:underline"
                    >
                      Review Cards Again
                    </button>
                  </div>

                  <PairMatchBoard
                    cards={currentBatch}
                    hideTashkeel={!showTashkeel}
                    autoPlayAudio={autoPlayAudio}
                    resetKey={`batch-${safeBatchIndex}-${batchSize}`}
                    onComplete={(stats) => {
                      setBatchResult(stats);
                      setBatchPhase("done");
                    }}
                  />
                </div>
              )}

              {/* Phase C: Batch Complete */}
              {batchPhase === "done" && (
                <div className="space-y-5">
                  <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-5 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="w-8 h-8 text-emerald-600 flex-shrink-0" />
                      <div>
                        <h3 className="text-base font-semibold text-emerald-950">
                          Batch {safeBatchIndex + 1} Complete!
                        </h3>
                        <p className="text-xs text-emerald-800 mt-0.5">
                          Matched {currentBatch.length} pairs in{" "}
                          {formatDuration(batchResult?.elapsedMs || 0)} •{" "}
                          {batchResult?.mistakes || 0} misclicks
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setBatchPhase("match");
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Replay Match
                      </button>
                      {safeBatchIndex < totalBatches - 1 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setBatchIndex((i) => i + 1);
                            setBatchPhase("expose");
                            setExposeIndex(0);
                            setBatchResult(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                        >
                          Next Batch ({safeBatchIndex + 2}/{totalBatches})
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setBatchIndex(0);
                            setBatchPhase("expose");
                            setExposeIndex(0);
                            setBatchResult(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Start Batches Over
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick recap list */}
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                    {currentBatch.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                      >
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => speakText(c.front, c.lang)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-sky-700 hover:bg-sky-50"
                            title="Listen"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                          <span dir="auto" className="font-semibold text-slate-900">
                            {formatFront(c)}
                          </span>
                        </div>
                        <span dir="auto" className="text-slate-600">
                          {c.back}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== MODE 2: PAIR MATCH ==================== */}
          {mode === "match" && (
            <div className="rounded-2xl bg-white/95 p-5 sm:p-6 shadow-sm ring-1 ring-slate-100 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                    Round {matchRound}
                  </span>
                  <span className="text-xs text-slate-500">
                    Covered{" "}
                    {Math.min(
                      matchCursor + currentMatchCards.length,
                      shuffledDeck.length
                    )}{" "}
                    / {shuffledDeck.length} words in cycle
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500">Pairs:</span>
                  {([5, 8] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setMatchBoardSize(sz)}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                        matchBoardSize === sz
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => rebuildMatchDeck(activePool)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 ml-1"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    Shuffle
                  </button>
                </div>
              </div>

              {matchResult ? (
                <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-6 text-center space-y-4">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                  <div>
                    <h3 className="text-base font-semibold text-emerald-950">
                      Round {matchRound} Cleared!
                    </h3>
                    <p className="text-xs text-emerald-800 mt-1">
                      Completed in {formatDuration(matchResult.elapsedMs)} •{" "}
                      {matchResult.mistakes} misclicks
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={replayMatchRound}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Replay Round
                    </button>
                    <button
                      type="button"
                      onClick={nextMatchRound}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                    >
                      Next Round
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <PairMatchBoard
                  cards={currentMatchCards}
                  hideTashkeel={!showTashkeel}
                  autoPlayAudio={autoPlayAudio}
                  resetKey={`match-${matchBoardKey}`}
                  onComplete={(stats) => setMatchResult(stats)}
                />
              )}
            </div>
          )}

          {/* ==================== MODE 3: QUICK TRIAGE ==================== */}
          {mode === "triage" && (
            <div className="rounded-2xl bg-white/95 p-5 sm:p-6 shadow-sm ring-1 ring-slate-100 space-y-5">
              {/* Triage Stats & Instant Hand-off Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-amber-50 px-3 py-1 font-semibold text-amber-800 ring-1 ring-amber-200">
                    Need to Learn: {triageToLearn.length}
                  </span>
                  <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-800 ring-1 ring-emerald-200">
                    Already Know: {triageKnown.length}
                  </span>
                  <span className="text-slate-500">
                    Remaining: {Math.max(0, scopedPool.length - triageIndex)}
                  </span>
                </div>

                {triageToLearn.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => launchFromTriage("batch")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-800"
                    >
                      Micro-Batch These {triageToLearn.length} Words
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => launchFromTriage("match")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                    >
                      Match These {triageToLearn.length} Words
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {triageDone || !currentTriageCard ? (
                <div className="py-8 text-center space-y-4">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      Triage Complete!
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Marked {triageToLearn.length} to learn and{" "}
                      {triageKnown.length} as already known.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {triageToLearn.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => launchFromTriage("batch")}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-xs font-medium text-white hover:bg-sky-800"
                        >
                          Micro-Batch These {triageToLearn.length} Words
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => launchFromTriage("match")}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                        >
                          Pair Match These {triageToLearn.length} Words
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setTriageIndex(0);
                        setTriageToLearn([]);
                        setTriageKnown([]);
                        setTriageHistory([]);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restart Triage
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-50/70 to-white p-6 sm:p-8 text-center space-y-5 shadow-xs">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>{currentTriageCard.deckName || "No deck"}</span>
                      <span>
                        Card {triageIndex + 1} of {scopedPool.length}
                      </span>
                    </div>

                    <div className="py-2 space-y-3">
                      <div
                        dir="auto"
                        className={`font-bold text-slate-900 leading-relaxed ${
                          currentTriageCard.lang === "ar"
                            ? "text-3xl sm:text-4xl"
                            : "text-2xl sm:text-3xl"
                        }`}
                      >
                        {formatFront(currentTriageCard)}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          speakText(
                            currentTriageCard.front,
                            currentTriageCard.lang
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100 ring-1 ring-sky-200 transition-colors"
                      >
                        <Volume2 className="w-4 h-4" />
                        Listen (R)
                      </button>
                    </div>

                    <div
                      onClick={() => setTriagePeeked((v) => !v)}
                      className="rounded-xl bg-slate-100/80 px-4 py-3.5 cursor-pointer select-none"
                    >
                      <div
                        dir="auto"
                        className={`text-base sm:text-lg font-medium text-slate-800 transition-all ${
                          !triagePeeked ? "blur-sm opacity-40" : ""
                        }`}
                      >
                        {currentTriageCard.back}
                      </div>
                      {!triagePeeked && (
                        <div className="text-[11px] text-slate-400 mt-1">
                          Click or press Space to peek translation
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Triage Action Buttons */}
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleTriageDecision("learn")}
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-300 px-5 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Need to Learn
                    </button>

                    <button
                      type="button"
                      onClick={handleTriageUndo}
                      disabled={triageHistory.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                      title="Undo last decision (Z)"
                    >
                      <Undo2 className="w-4 h-4" />
                      Undo
                    </button>

                    <button
                      type="button"
                      onClick={() => handleTriageDecision("know")}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors"
                    >
                      Already Know
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

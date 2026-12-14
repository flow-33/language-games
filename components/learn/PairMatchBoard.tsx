"use client";

import { useState, useEffect, useRef } from "react";
import { Volume2, Check } from "lucide-react";
import { speakText, stripTashkeel } from "@/lib/speak";

export type LearnCard = {
  id: string;
  lang: string;
  front: string;
  back: string;
  deckId: string | null;
  deckName: string | null;
  mastery: number;
  repCount: number;
};

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function PairMatchBoard({
  cards,
  hideTashkeel,
  autoPlayAudio,
  onComplete,
  resetKey,
}: {
  cards: LearnCard[];
  hideTashkeel: boolean;
  autoPlayAudio: boolean;
  onComplete: (stats: { elapsedMs: number; mistakes: number }) => void;
  resetKey?: string | number;
}) {
  const [leftOrder, setLeftOrder] = useState<LearnCard[]>([]);
  const [rightOrder, setRightOrder] = useState<LearnCard[]>([]);
  const [selectedLeftId, setSelectedLeftId] = useState<string | null>(null);
  const [selectedRightId, setSelectedRightId] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(new Set());
  const [mismatchPair, setMismatchPair] = useState<{
    leftId: string;
    rightId: string;
  } | null>(null);
  const [mistakes, setMistakes] = useState(0);

  const startTimeRef = useRef<number | null>(null);
  const completedRef = useRef(false);
  const mismatchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLeftOrder(shuffleArray(cards));
    setRightOrder(shuffleArray(cards));
    setSelectedLeftId(null);
    setSelectedRightId(null);
    setMatchedIds(new Set());
    setMismatchPair(null);
    setMistakes(0);
    startTimeRef.current = null;
    completedRef.current = false;

    return () => {
      if (mismatchTimeoutRef.current) {
        clearTimeout(mismatchTimeoutRef.current);
      }
    };
  }, [cards, resetKey]);

  function ensureStarted() {
    if (startTimeRef.current === null) {
      startTimeRef.current = Date.now();
    }
  }

  function evaluatePair(leftId: string, rightId: string) {
    if (leftId === rightId) {
      const nextMatched = new Set(matchedIds);
      nextMatched.add(leftId);
      setMatchedIds(nextMatched);
      setSelectedLeftId(null);
      setSelectedRightId(null);

      if (nextMatched.size === cards.length && !completedRef.current) {
        completedRef.current = true;
        const elapsedMs =
          startTimeRef.current !== null
            ? Date.now() - startTimeRef.current
            : 0;
        setTimeout(() => {
          onComplete({ elapsedMs, mistakes });
        }, 240);
      }
    } else {
      setMistakes((m) => m + 1);
      setMismatchPair({ leftId, rightId });
      if (mismatchTimeoutRef.current) {
        clearTimeout(mismatchTimeoutRef.current);
      }
      mismatchTimeoutRef.current = setTimeout(() => {
        setMismatchPair(null);
        setSelectedLeftId(null);
        setSelectedRightId(null);
      }, 360);
    }
  }

  function handleLeftClick(card: LearnCard) {
    if (matchedIds.has(card.id) || mismatchPair) return;
    ensureStarted();

    if (autoPlayAudio) {
      speakText(card.front, card.lang);
    }

    if (selectedRightId) {
      evaluatePair(card.id, selectedRightId);
    } else {
      setSelectedLeftId((prev) => (prev === card.id ? null : card.id));
    }
  }

  function handleRightClick(card: LearnCard) {
    if (matchedIds.has(card.id) || mismatchPair) return;
    ensureStarted();

    if (selectedLeftId) {
      evaluatePair(selectedLeftId, card.id);
    } else {
      setSelectedRightId((prev) => (prev === card.id ? null : card.id));
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          Matched <strong className="text-slate-800">{matchedIds.size}</strong>{" "}
          of <strong className="text-slate-800">{cards.length}</strong> pairs
        </span>
        <span>
          Misclicks: <strong className="text-slate-800">{mistakes}</strong>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {/* Left column: Target language */}
        <div className="space-y-2 sm:space-y-2.5 min-w-0">
          {leftOrder.map((card) => {
            const isMatched = matchedIds.has(card.id);
            const isSelected = selectedLeftId === card.id;
            const isMismatch = mismatchPair?.leftId === card.id;
            const displayFront =
              hideTashkeel && card.lang === "ar"
                ? stripTashkeel(card.front)
                : card.front;

            return (
              <div
                key={card.id}
                onClick={() => handleLeftClick(card)}
                role="button"
                tabIndex={isMatched ? -1 : 0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleLeftClick(card);
                  }
                }}
                className={`w-full min-h-[52px] rounded-xl px-2 sm:px-4 py-2.5 sm:py-3.5 border transition-all flex items-center justify-between gap-1.5 sm:gap-3 select-none break-words ${
                  isMatched
                    ? "bg-emerald-50/70 border-emerald-200 text-emerald-700 opacity-60 cursor-default"
                    : isMismatch
                    ? "bg-amber-50 border-amber-400 text-amber-900 ring-2 ring-amber-300/60"
                    : isSelected
                    ? "bg-sky-50 border-sky-500 text-sky-950 ring-2 ring-sky-500/30 shadow-sm cursor-pointer"
                    : "bg-white border-slate-200 text-slate-900 hover:border-slate-300 hover:bg-slate-50/70 shadow-xs cursor-pointer"
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    speakText(card.front, card.lang);
                  }}
                  className="p-1 sm:p-1.5 rounded-lg text-slate-400 hover:text-sky-700 hover:bg-sky-100/70 transition-colors flex-shrink-0"
                  title="Play pronunciation"
                  aria-label={`Pronounce ${card.front}`}
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <span
                  dir="auto"
                  className={`flex-1 min-w-0 font-semibold leading-snug ${
                    card.lang === "ar" ? "text-lg" : "text-base"
                  }`}
                >
                  {displayFront}
                </span>
                {isMatched && (
                  <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                )}
              </div>
            );
          })}
        </div>

        {/* Right column: English translations */}
        <div className="space-y-2 sm:space-y-2.5 min-w-0">
          {rightOrder.map((card) => {
            const isMatched = matchedIds.has(card.id);
            const isSelected = selectedRightId === card.id;
            const isMismatch = mismatchPair?.rightId === card.id;

            return (
              <button
                key={card.id}
                type="button"
                disabled={isMatched}
                onClick={() => handleRightClick(card)}
                className={`w-full min-h-[52px] text-left rounded-xl px-2.5 sm:px-4 py-2.5 sm:py-3.5 border transition-all flex items-center justify-between gap-1.5 sm:gap-3 select-none break-words ${
                  isMatched
                    ? "bg-emerald-50/70 border-emerald-200 text-emerald-700 opacity-60 cursor-default"
                    : isMismatch
                    ? "bg-amber-50 border-amber-400 text-amber-900 ring-2 ring-amber-300/60"
                    : isSelected
                    ? "bg-sky-50 border-sky-500 text-sky-950 ring-2 ring-sky-500/30 shadow-sm cursor-pointer"
                    : "bg-white border-slate-200 text-slate-800 hover:border-slate-300 hover:bg-slate-50/70 shadow-xs cursor-pointer"
                }`}
              >
                <span dir="auto" className="flex-1 text-sm sm:text-base font-medium leading-snug">
                  {card.back}
                </span>
                {isMatched && (
                  <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

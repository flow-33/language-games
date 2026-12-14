"use client";

import { RotateCcw, X } from "lucide-react";

export type SessionEntry = {
  cardId: string;
  front: string;
  back: string;
  lang: string;
  type: string; // written-exact | written-almost | written-wrong | mcq-* | skip
};

function outcome(type: string): "right" | "almost" | "wrong" {
  if (type.endsWith("exact")) return "right";
  if (type.endsWith("almost")) return "almost";
  return "wrong";
}

/** End-of-session recap: how it went and which words to look at again. */
export function SessionSummary({
  entries,
  onContinue,
  onRestart,
  onClose,
}: {
  entries: SessionEntry[];
  onContinue?: () => void;
  onRestart: () => void;
  onClose?: () => void;
}) {
  const total = entries.length;
  const right = entries.filter((e) => outcome(e.type) === "right").length;
  const almost = entries.filter((e) => outcome(e.type) === "almost").length;
  const wrong = total - right - almost;
  const accuracy = total ? Math.round(((right + almost * 0.5) / total) * 100) : 0;

  // Last result per card decides whether it still needs work.
  const last = new Map<string, SessionEntry>();
  for (const e of entries) last.set(e.cardId, e);
  const toReview = Array.from(last.values()).filter((e) => outcome(e.type) !== "right");
  const cards = new Set(entries.map((e) => e.cardId)).size;

  return (
    <div className="rounded-2xl bg-white p-5 sm:p-6 shadow-sm ring-1 ring-slate-200 grid gap-4" role="region" aria-label="Session summary">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Session summary</h2>
          <p className="text-sm text-slate-500">
            {total} answer{total === 1 ? "" : "s"} on {cards} card{cards === 1 ? "" : "s"}
          </p>
        </div>
        {onClose && (
          <button onClick={onClose} aria-label="Close summary" className="p-2 rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-4 gap-2 text-center">
        {[
          { label: "Score", value: `${accuracy}%`, cls: "bg-slate-900 text-white" },
          { label: "Right", value: right, cls: "bg-emerald-50 text-emerald-800" },
          { label: "Almost", value: almost, cls: "bg-amber-50 text-amber-800" },
          { label: "Missed", value: wrong, cls: "bg-rose-50 text-rose-800" },
        ].map((s) => (
          <div key={s.label} className={`rounded-xl px-2 py-3 ${s.cls}`}>
            <div className="text-xl font-bold tabular-nums">{s.value}</div>
            <div className="text-[11px] font-medium opacity-80">{s.label}</div>
          </div>
        ))}
      </div>

      {toReview.length > 0 ? (
        <div>
          <div className="text-sm font-medium text-slate-800 mb-1.5">Words to look at again</div>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {toReview.map((e) => (
              <li key={e.cardId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="font-semibold text-slate-900" dir={e.lang === "ar" ? "rtl" : undefined} lang={e.lang}>
                  {e.front}
                </span>
                <span className="text-slate-600 text-right">{e.back}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500 mt-1.5">These come back sooner in your reviews.</p>
        </div>
      ) : (
        <p className="text-sm text-emerald-700">Every card ended on a right answer. Nice work.</p>
      )}

      <div className="flex flex-wrap gap-2">
        {onContinue && (
          <button onClick={onContinue} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 text-white px-4 py-2.5 text-sm font-medium">
            Keep practising
          </button>
        )}
        <button onClick={onRestart} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700">
          <RotateCcw className="w-4 h-4" /> Start a new session
        </button>
      </div>
    </div>
  );
}

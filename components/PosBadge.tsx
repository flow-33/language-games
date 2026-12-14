const COLORS: Record<string, string> = {
  noun: "bg-sky-100 text-sky-800",
  verb: "bg-rose-100 text-rose-800",
  adjective: "bg-amber-100 text-amber-800",
  adverb: "bg-lime-100 text-lime-800",
  expression: "bg-violet-100 text-violet-800",
  preposition: "bg-teal-100 text-teal-800",
  pronoun: "bg-cyan-100 text-cyan-800",
  conjunction: "bg-orange-100 text-orange-800",
  number: "bg-slate-200 text-slate-700",
};

export function PosBadge({ pos, className = "" }: { pos: string | null | undefined; className?: string }) {
  if (!pos) return null;
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
        COLORS[pos] ?? "bg-slate-100 text-slate-600"
      } ${className}`}
    >
      {pos}
    </span>
  );
}

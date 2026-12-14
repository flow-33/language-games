"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, Dumbbell, Sparkles, Users, X, Check } from "lucide-react";
import { withBasePath } from "@/lib/basePath";
import { langLabel } from "@/lib/langs";

/** First-run guide per language: shown until the language has 10 cards or the person hides it. */
export function GettingStarted({ lang }: { lang: string }) {
  const router = useRouter();
  const [count, setCount] = useState<number | null>(null);
  const [hasSample, setHasSample] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const storageKey = `lg-getting-started-hidden-${lang}`;

  useEffect(() => {
    setHidden(localStorage.getItem(storageKey) === "1");
    fetch(withBasePath(`/api/decks?lang=${lang}`))
      .then((r) => (r.ok ? r.json() : []))
      .then((decks: { name: string; cardCount: number }[]) => {
        setCount(decks.reduce((n, d) => n + (d.cardCount || 0), 0));
        setHasSample(decks.some((d) => d.name.startsWith("Starter:")));
      })
      .catch(() => setCount(null));
  }, [lang, storageKey]);

  if (hidden || count === null || count >= 10) return null;

  async function addSample() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(withBasePath("/api/onboarding"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || "Couldn't add the sample cards");
      setHasSample(true);
      setCount((c) => (c ?? 0) + 5);
      router.refresh();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const steps = [
    {
      done: hasSample || count > 0,
      icon: Sparkles,
      title: "Try 5 sample cards",
      text: `Five everyday ${langLabel(lang)} words with type, pronunciation and an example.`,
      action: hasSample ? null : (
        <button onClick={addSample} disabled={busy} className="rounded-lg bg-slate-900 text-white px-3 py-2 text-sm font-medium disabled:opacity-50 min-h-[40px]">
          {busy ? "Adding…" : "Add sample cards"}
        </button>
      ),
    },
    {
      done: false,
      icon: BookOpen,
      title: "Meet them in Learn",
      text: "See each word with audio, then match pairs. Nothing is graded yet.",
      action: <Link href={`/learn?lang=${lang}`} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium min-h-[40px] inline-flex items-center">Open Learn</Link>,
    },
    {
      done: false,
      icon: Dumbbell,
      title: "Recall them in Practice",
      text: "Type or pick the answer. Words you miss come back sooner.",
      action: <Link href={`/practice?lang=${lang}`} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium min-h-[40px] inline-flex items-center">Open Practice</Link>,
    },
    {
      done: false,
      icon: Sparkles,
      title: "Add your own words",
      text: "Paste any lesson or text into your AI with our prompt, then paste the answer back.",
      action: <Link href={`/cards?lang=${lang}&add=ai`} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium min-h-[40px] inline-flex items-center">Add from text</Link>,
    },
    {
      done: false,
      icon: Users,
      title: "Connect your teacher (optional)",
      text: "Share chosen folders with a teacher, or see what they share with you.",
      action: <Link href={`/classes?lang=${lang}`} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium min-h-[40px] inline-flex items-center">Open Classes</Link>,
    },
  ];

  return (
    <section className="rounded-2xl bg-white p-4 sm:p-5 shadow-sm ring-1 ring-sky-100" aria-labelledby="gs-h">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h2 id="gs-h" className="font-semibold text-slate-900">Get started with {langLabel(lang)}</h2>
          <p className="text-sm text-slate-500">Five steps, about five minutes.</p>
        </div>
        <button
          aria-label="Hide the getting-started guide"
          className="p-2 rounded-lg hover:bg-slate-100"
          onClick={() => {
            localStorage.setItem(storageKey, "1");
            setHidden(true);
          }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700 mb-2">{error}</p>}
      <ol className="grid gap-2">
        {steps.map((s, i) => (
          <li key={s.title} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
            <div className="flex items-start gap-3 flex-1">
              <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${s.done ? "bg-emerald-600 text-white" : "bg-white ring-1 ring-slate-200 text-slate-600"}`}>
                {s.done ? <Check className="w-3.5 h-3.5" /> : i + 1}
              </span>
              <div>
                <div className="text-sm font-medium text-slate-900">{s.title}</div>
                <div className="text-xs text-slate-500">{s.text}</div>
              </div>
            </div>
            {s.action && <div className="sm:shrink-0 pl-9 sm:pl-0">{s.action}</div>}
          </li>
        ))}
      </ol>
    </section>
  );
}

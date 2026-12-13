"use client";

import { useState, useEffect, useMemo } from "react";
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  Legend,
} from "recharts";
import {
  BookOpen,
  TrendingUp,
  Target,
  ArrowRight,
  Clock,
  CheckCircle2,
  XCircle,
  FileText,
  Award,
  Play,
  Pencil,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MotionCard, AnimatedNumber, FadeSwitch } from "./MotionPrimitives";
import { withBasePath } from "@/lib/basePath";
import { motion } from "framer-motion";
import { TTSStatus } from "./TTSStatus";

type Stats = {
  totalCards: number;
  totalDecks: number;
  avgMastery: number;
  masteryDistribution: {
    low: number;
    medium: number;
    high: number;
  };
  needsAttention: number;
  recentReviews: number;
  recentPracticedDecks?: { id: string; name: string; lastReviewed: string }[];
  testStats?: {
    total: number;
    correct: number;
    incorrect: number;
    byType: {
      "complete-sentence": number;
      "comprehension-written": number;
      "comprehension-audio": number;
      dialogue: number;
    };
    recentTests: Array<{
      id: string;
      testType: string;
      question: string;
      isCorrect: boolean | null;
      takenAt: string;
    }>;
  };
  cardsByLang: { lang: string; count: number }[];
  dueSoon: number;
  decksByMastery?: {
    id: string;
    name: string;
    avgMastery: number;
    cardCount: number;
  }[];
  masteryTimeSeries?: {
    date: string;
    day: string;
    low: number;
    medium: number;
    high: number;
  }[];
  masteryTimeSeriesDaily?: {
    date: string;
    day: string;
    low: number;
    medium: number;
    high: number;
  }[];
};

const LANGS: Record<string, string> = {
  es: "Spanish",
  ar: "Arabic",
  hi: "Hindi",
  zh: "Chinese",
  fr: "French",
};

const COLORS = {
  low: "#f97373",
  medium: "#fbbf24",
  high: "#22c55e",
};

const CARD_BASE =
  "rounded-2xl bg-white/90 shadow-sm ring-1 ring-slate-100 " +
  "transition-shadow duration-150 ease-out hover:shadow-md";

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

function formatTimeAgo(dateStr: string): string {
  const diffHours = Math.max(
    0,
    Math.floor((Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60))
  );
  if (diffHours < 1) return "just now";
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${Math.floor(diffHours / 24)}d ago`;
}

type DeckSortMode = "needs-work" | "strongest" | "alpha";
type ActivityTab = "activity" | "tests";

export function DashboardStats() {
  const searchParams = useSearchParams();
  const lang = searchParams?.get("lang");
  const langSuffix = lang ? `?lang=${lang}` : "";

  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [showCumulative, setShowCumulative] = useState(true);
  const [deckSort, setDeckSort] = useState<DeckSortMode>("needs-work");
  const [deckQuery, setDeckQuery] = useState("");
  const [activityTab, setActivityTab] = useState<ActivityTab>("activity");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const fetchStats = async () => {
      try {
        const url = withBasePath(
          lang ? `/api/dashboard-stats?lang=${lang}` : "/api/dashboard-stats"
        );
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) {
          if (!cancelled) setLoading(false);
          return;
        }
        const data = await res.json();
        if (!cancelled && !data.error) {
          setStats(data);
        }
      } catch (err) {
        console.error("Error fetching stats:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchStats();
    return () => {
      cancelled = true;
    };
  }, [lang]);

  const sortedDecks = useMemo(() => {
    const list = stats?.decksByMastery || [];
    const q = deckQuery.trim().toLowerCase();
    const filtered = q
      ? list.filter((d) => d.name.toLowerCase().includes(q))
      : list;

    return [...filtered].sort((a, b) => {
      if (deckSort === "needs-work") {
        return a.avgMastery - b.avgMastery || a.name.localeCompare(b.name);
      }
      if (deckSort === "strongest") {
        return b.avgMastery - a.avgMastery || a.name.localeCompare(b.name);
      }
      return a.name.localeCompare(b.name);
    });
  }, [stats?.decksByMastery, deckSort, deckQuery]);

  if (loading || !stats) {
    return (
      <div className="grid gap-5">
        <div className="h-14 bg-slate-100 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-slate-100 rounded-2xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-slate-100 rounded-2xl animate-pulse" />
      </div>
    );
  }

  const masteryDist = stats.masteryDistribution || {
    low: 0,
    medium: 0,
    high: 0,
  };
  const totalMasteryCards =
    (masteryDist.low || 0) + (masteryDist.medium || 0) + (masteryDist.high || 0);
  const lowPct =
    totalMasteryCards > 0 ? (masteryDist.low / totalMasteryCards) * 100 : 0;
  const medPct =
    totalMasteryCards > 0 ? (masteryDist.medium / totalMasteryCards) * 100 : 0;
  const highPct =
    totalMasteryCards > 0 ? (masteryDist.high / totalMasteryCards) * 100 : 0;

  const avgMasteryPercent = Math.round((stats.avgMastery || 0) * 100);
  const testTotal = stats.testStats?.total || 0;
  const testGraded =
    (stats.testStats?.correct || 0) + (stats.testStats?.incorrect || 0);
  const testAccuracy =
    testGraded > 0
      ? Math.round(((stats.testStats?.correct || 0) / testGraded) * 100)
      : null;

  const title = lang ? `${LANGS[lang] || lang} Overview` : "Overview";

  return (
    <div className="grid gap-5">
      {/* 1. Unified Header / Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            {title}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {stats.totalCards || 0} cards across {stats.totalDecks || 0} decks
            {stats.needsAttention > 0
              ? ` • ${stats.needsAttention} need review`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(!lang || lang === "ar") && <TTSStatus />}
          <Link
            href={`/cards${langSuffix}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Edit Cards
          </Link>
          <Link
            href={`/learn${langSuffix}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100 transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Learn
          </Link>
          <Link
            href={`/test${langSuffix}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Take Test
          </Link>
          <Link
            href={`/practice${langSuffix}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-sky-800 transition-colors"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Practice
          </Link>
        </div>
      </div>

      {/* 2. Compact 4-KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MotionCard className={`${CARD_BASE} p-4`} delay={0.02}>
          <div className="flex items-center gap-2 text-slate-500 mb-2">
            <BookOpen className="w-4 h-4 text-sky-600" />
            <span className="text-xs font-medium">Vocabulary</span>
          </div>
          <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            <AnimatedNumber value={stats.totalCards || 0} />
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {stats.totalDecks || 0} decks
          </div>
          <div
            className="mt-2.5 flex h-1.5 w-full rounded-full overflow-hidden bg-slate-100"
            title={`Low: ${masteryDist.low} • Medium: ${masteryDist.medium} • High: ${masteryDist.high}`}
          >
            <div style={{ width: `${lowPct}%`, backgroundColor: COLORS.low }} />
            <div style={{ width: `${medPct}%`, backgroundColor: COLORS.medium }} />
            <div style={{ width: `${highPct}%`, backgroundColor: COLORS.high }} />
          </div>
        </MotionCard>

        <MotionCard className={`${CARD_BASE} p-4`} delay={0.05}>
          <div className="flex items-center gap-2 text-slate-500 mb-2">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            <span className="text-xs font-medium">Avg Mastery</span>
          </div>
          <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            <AnimatedNumber value={avgMasteryPercent} />%
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {masteryDist.high} mastered (&gt;70%)
          </div>
          <div className="mt-2.5 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <motion.div
              className="h-1.5 rounded-full"
              style={{
                backgroundColor:
                  avgMasteryPercent < 30
                    ? COLORS.low
                    : avgMasteryPercent < 70
                    ? COLORS.medium
                    : COLORS.high,
              }}
              initial={{ width: 0 }}
              animate={{ width: `${avgMasteryPercent}%` }}
              transition={{ type: "spring", stiffness: 120, damping: 20 }}
            />
          </div>
        </MotionCard>

        <MotionCard className={`${CARD_BASE} p-4`} delay={0.08}>
          <div className="flex items-center gap-2 text-slate-500 mb-2">
            <Target className="w-4 h-4 text-amber-600" />
            <span className="text-xs font-medium">7-Day Reviews</span>
          </div>
          <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            <AnimatedNumber value={stats.recentReviews || 0} />
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {stats.needsAttention || 0} due for review
          </div>
        </MotionCard>

        <MotionCard className={`${CARD_BASE} p-4`} delay={0.11}>
          <div className="flex items-center gap-2 text-slate-500 mb-2">
            <Award className="w-4 h-4 text-violet-600" />
            <span className="text-xs font-medium">Test Accuracy</span>
          </div>
          <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            {testAccuracy !== null ? `${testAccuracy}%` : "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {testTotal} {testTotal === 1 ? "test" : "tests"} this week
          </div>
        </MotionCard>
      </div>

      {/* 3. Consolidated 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Decks & Mastery Focus */}
        <MotionCard className={`${CARD_BASE} p-5 lg:col-span-7 flex flex-col`} delay={0.14}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Decks &amp; Mastery Focus
              </h3>
              <p className="text-[11px] text-slate-500">
                Click a deck to practice or jump to its cards
              </p>
            </div>
            <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 text-[11px] font-medium">
              {(
                [
                  { id: "needs-work", label: "Needs Work" },
                  { id: "strongest", label: "Strongest" },
                  { id: "alpha", label: "A–Z" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDeckSort(opt.id)}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    deckSort === opt.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {(stats.decksByMastery?.length || 0) > 8 && (
            <div className="relative mb-3">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={deckQuery}
                onChange={(e) => setDeckQuery(e.target.value)}
                placeholder="Filter decks..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-3 py-1.5 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>
          )}

          <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-100 -mx-2 px-2">
            {sortedDecks.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No decks found.
              </div>
            ) : (
              sortedDecks.map((deck) => {
                const pct = Math.round((deck.avgMastery || 0) * 100);
                const practiceHref = `/practice?deckId=${deck.id}${
                  lang ? `&lang=${lang}` : ""
                }`;
                const cardsHref = `/cards?deckId=${deck.id}${
                  lang ? `&lang=${lang}` : ""
                }`;

                return (
                  <div
                    key={deck.id}
                    className="group flex items-center gap-3 py-2.5 px-2 rounded-xl hover:bg-slate-50 transition-colors"
                  >
                    <Link
                      href={practiceHref}
                      className="flex-1 min-w-0 flex items-center gap-3"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-medium text-slate-800 truncate group-hover:text-sky-700 transition-colors">
                            {deck.name}
                          </span>
                          <span className="text-[11px] text-slate-400 whitespace-nowrap tabular-nums">
                            {deck.cardCount} cards
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-1.5 rounded-full transition-all"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: masteryBarColor(pct),
                              }}
                            />
                          </div>
                          <span className="text-[11px] font-medium text-slate-600 w-8 text-right tabular-nums">
                            {pct}%
                          </span>
                        </div>
                      </div>
                    </Link>

                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <Link
                        href={`/learn?deckId=${deck.id}${lang ? `&lang=${lang}` : ""}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-sky-700 hover:bg-sky-50"
                        title={`Learn ${deck.name}`}
                      >
                        <BookOpen className="w-3 h-3" />
                      </Link>
                      <Link
                        href={practiceHref}
                        className="p-1.5 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100"
                        title={`Practice ${deck.name}`}
                      >
                        <Play className="w-3 h-3 fill-current" />
                      </Link>
                      <Link
                        href={cardsHref}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
                        title={`Edit cards in ${deck.name}`}
                      >
                        <Pencil className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </MotionCard>

        {/* Right: Activity & Tests (2-tab consolidated card) */}
        <MotionCard className={`${CARD_BASE} p-5 lg:col-span-5 flex flex-col`} delay={0.17}>
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setActivityTab("activity")}
                className={`px-3 py-1 rounded-md transition-colors ${
                  activityTab === "activity"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Recent Activity
              </button>
              <button
                type="button"
                onClick={() => setActivityTab("tests")}
                className={`px-3 py-1 rounded-md transition-colors ${
                  activityTab === "tests"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Tests ({testTotal})
              </button>
            </div>
            <Link
              href={
                activityTab === "activity"
                  ? `/practice${langSuffix}`
                  : `/test${langSuffix}`
              }
              className="text-xs font-medium text-sky-600 hover:text-sky-700 inline-flex items-center gap-1"
            >
              {activityTab === "activity" ? "Study" : "New Test"}
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          {activityTab === "activity" ? (
            <div className="flex-1 space-y-2">
              {stats.recentPracticedDecks &&
              stats.recentPracticedDecks.length > 0 ? (
                <>
                  <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wide">
                    Jump back in
                  </div>
                  <div className="space-y-1.5">
                    {stats.recentPracticedDecks.map((deck) => (
                      <Link
                        key={deck.id}
                        href={`/practice?deckId=${deck.id}${
                          lang ? `&lang=${lang}` : ""
                        }`}
                        className="flex items-center justify-between rounded-xl bg-slate-50 hover:bg-sky-50/70 px-3 py-2.5 text-xs transition-colors group"
                      >
                        <span className="font-medium text-slate-800 group-hover:text-sky-700 truncate pr-2">
                          {deck.name}
                        </span>
                        <span className="text-slate-400 flex items-center gap-1 flex-shrink-0">
                          <Clock className="w-3 h-3" />
                          {formatTimeAgo(deck.lastReviewed)}
                        </span>
                      </Link>
                    ))}
                  </div>
                </>
              ) : (
                <div className="py-10 text-center space-y-3">
                  <p className="text-xs text-slate-500">
                    No deck reviews recorded in the last 7 days.
                  </p>
                  <Link
                    href={`/practice${langSuffix}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-sky-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-800"
                  >
                    Start practicing
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              )}

              {!lang && stats.cardsByLang && stats.cardsByLang.length > 0 && (
                <div className="pt-3 mt-3 border-t border-slate-100">
                  <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wide mb-2">
                    By Language
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {stats.cardsByLang.map((item) => (
                      <Link
                        key={item.lang}
                        href={`/?lang=${item.lang}`}
                        className="rounded-full bg-slate-100 hover:bg-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors"
                      >
                        {LANGS[item.lang] || item.lang}: {item.count}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 space-y-3">
              {stats.testStats && stats.testStats.total > 0 ? (
                <>
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center">
                    <div>
                      <div className="text-[11px] text-slate-500">Correct</div>
                      <div className="text-lg font-semibold text-emerald-600">
                        {stats.testStats.correct}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Incorrect</div>
                      <div className="text-lg font-semibold text-red-600">
                        {stats.testStats.incorrect}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Accuracy</div>
                      <div className="text-lg font-semibold text-slate-900">
                        {testAccuracy !== null ? `${testAccuracy}%` : "—"}
                      </div>
                    </div>
                  </div>

                  {stats.testStats.byType && (
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-600">
                      <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 flex justify-between">
                        <span>Complete</span>
                        <span className="font-semibold">
                          {stats.testStats.byType["complete-sentence"] || 0}
                        </span>
                      </div>
                      <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 flex justify-between">
                        <span>Written</span>
                        <span className="font-semibold">
                          {stats.testStats.byType["comprehension-written"] || 0}
                        </span>
                      </div>
                      <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 flex justify-between">
                        <span>Audio</span>
                        <span className="font-semibold">
                          {stats.testStats.byType["comprehension-audio"] || 0}
                        </span>
                      </div>
                      <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 flex justify-between">
                        <span>Dialogue</span>
                        <span className="font-semibold">
                          {stats.testStats.byType.dialogue || 0}
                        </span>
                      </div>
                    </div>
                  )}

                  {stats.testStats.recentTests &&
                    stats.testStats.recentTests.length > 0 && (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {stats.testStats.recentTests.map((test) => (
                          <div
                            key={test.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              {test.isCorrect === true ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                              ) : test.isCorrect === false ? (
                                <XCircle className="w-3.5 h-3.5 text-red-600 flex-shrink-0" />
                              ) : (
                                <FileText className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                              )}
                              <span className="truncate text-slate-700">
                                {test.question}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-400 flex-shrink-0">
                              {formatTimeAgo(test.takenAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                </>
              ) : (
                <div className="py-10 text-center space-y-3">
                  <p className="text-xs text-slate-500">
                    No tests taken in the last 7 days.
                  </p>
                  <Link
                    href={`/test${langSuffix}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-sky-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-800"
                  >
                    Start your first test
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              )}
            </div>
          )}
        </MotionCard>
      </div>

      {/* 4. Mastery Over Time - Area Chart */}
      {stats.masteryTimeSeries && stats.masteryTimeSeries.length > 0 && (
        <MotionCard className={`${CARD_BASE} p-5`} delay={0.2}>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Mastery Distribution Over Time
            </h3>
            <div className="relative inline-flex items-center bg-slate-100 rounded-full px-1 py-0.5">
              <motion.button
                type="button"
                onClick={() => setShowCumulative(true)}
                className={`relative z-10 px-3 py-1 text-xs rounded-full ${
                  showCumulative ? "text-white" : "text-slate-600"
                }`}
              >
                Cumulative
              </motion.button>
              <motion.button
                type="button"
                onClick={() => setShowCumulative(false)}
                className={`relative z-10 px-3 py-1 text-xs rounded-full ${
                  !showCumulative ? "text-white" : "text-slate-600"
                }`}
              >
                Daily
              </motion.button>
              <motion.div
                layout
                layoutId="mastery-toggle-pill"
                className="absolute top-1 bottom-1 w-1/2 rounded-full bg-sky-600"
                style={{ left: showCumulative ? "4px" : "50%" }}
                transition={{ type: "spring", stiffness: 260, damping: 24 }}
              />
            </div>
          </div>
          <FadeSwitch activeKey={showCumulative ? "cumulative" : "daily"}>
            {(mode) => (
              <ResponsiveContainer minWidth={0} width="100%" height={240}>
                <AreaChart
                  data={
                    mode === "cumulative"
                      ? stats.masteryTimeSeries
                      : stats.masteryTimeSeriesDaily || stats.masteryTimeSeries
                  }
                  margin={{ top: 10, right: 20, left: 0, bottom: 0 }}
                >
                  <CartesianGrid
                    stroke="#e5e7eb"
                    strokeDasharray="4 4"
                    vertical={false}
                  />
                  <defs>
                    <linearGradient id="colorLow" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={COLORS.low} stopOpacity={0.8} />
                      <stop offset="95%" stopColor={COLORS.low} stopOpacity={0.1} />
                    </linearGradient>
                    <linearGradient id="colorMedium" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="5%"
                        stopColor={COLORS.medium}
                        stopOpacity={0.8}
                      />
                      <stop
                        offset="95%"
                        stopColor={COLORS.medium}
                        stopOpacity={0.1}
                      />
                    </linearGradient>
                    <linearGradient id="colorHigh" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={COLORS.high} stopOpacity={0.8} />
                      <stop offset="95%" stopColor={COLORS.high} stopOpacity={0.1} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="day"
                    tick={{ fontSize: 11 }}
                    interval="preserveStartEnd"
                  />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(value: number, name: string) => {
                      const label =
                        name === "low"
                          ? "Low (<30%)"
                          : name === "medium"
                          ? "Medium (30-70%)"
                          : "High (>70%)";
                      return [`${value} cards`, label];
                    }}
                    labelFormatter={(label) => `Date: ${label}`}
                  />
                  <Legend
                    formatter={(value) => {
                      if (value === "low") return "Low (<30%)";
                      if (value === "medium") return "Medium (30-70%)";
                      if (value === "high") return "High (>70%)";
                      return value;
                    }}
                    iconType="circle"
                  />
                  <Area
                    type="monotone"
                    dataKey="low"
                    stackId="1"
                    stroke={COLORS.low}
                    fill="url(#colorLow)"
                  />
                  <Area
                    type="monotone"
                    dataKey="medium"
                    stackId="1"
                    stroke={COLORS.medium}
                    fill="url(#colorMedium)"
                  />
                  <Area
                    type="monotone"
                    dataKey="high"
                    stackId="1"
                    stroke={COLORS.high}
                    fill="url(#colorHigh)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </FadeSwitch>
        </MotionCard>
      )}
    </div>
  );
}

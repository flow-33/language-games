"use client";

import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, XCircle, AlertCircle, HelpCircle, Search, Plus } from "lucide-react";
import { PronunciationButton } from "@/components/PronunciationButton";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Dot } from "recharts";
import { MotionCard } from "@/components/MotionPrimitives";
import { withBasePath } from "@/lib/basePath";
import { FolderPicks } from "@/components/FolderPicks";
import { SessionSummary, SessionEntry } from "@/components/SessionSummary";
import Link from "next/link";

type Card = {
  id: string;
  lang: string;
  front: string;
  back: string;
  deckId?: string;
  deckName?: string | null;
  ease: number;
  interval: number;
  repCount: number;
  due?: string; // ISO date string
  mastery?: number; // 0.0 to 1.0
  perfectFrontToBack?: number;
  perfectBackToFront?: number;
};

export default function Practice() {
  const [card, setCard] = useState<Card | null>(null);
  const [answer, setAnswer] = useState("");
  const [state, setState] = useState<"asking" | "checked" | "mc">("asking");
  const [options, setOptions] = useState<string[]>([]);
  const [decks, setDecks] = useState<{ id: string; name: string; lang: string; cardCount: number; folderPath?: string | null }[]>([]);
  const [selectedDeckIds, setSelectedDeckIds] = useState<string[]>([]);
  const [selectedAllSets, setSelectedAllSets] = useState<boolean>(true);
  const [deckSearch, setDeckSearch] = useState<string>("");
  const [showDeckDropdown, setShowDeckDropdown] = useState<boolean>(false);
  const [showSearchBar, setShowSearchBar] = useState<boolean>(false);
  const [lastCorrect, setLastCorrect] = useState<boolean | null>(null);
  const [lastAlmost, setLastAlmost] = useState<boolean>(false);
  const [autoNextMs, setAutoNextMs] = useState<number>(4000);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(false);
  const [timerId, setTimerId] = useState<any>(null);
  const [direction, setDirection] = useState<"frontToBack" | "backToFront" | "random">("random");
  const [promptSide, setPromptSide] = useState<"front" | "back">("front");
  const [tickId, setTickId] = useState<any>(null);
  const [remainingMs, setRemainingMs] = useState<number>(4000);
  const [lastScore, setLastScore] = useState<number | null>(null);
  const [lastNormUser, setLastNormUser] = useState<string>("");
  const [lastNormExpected, setLastNormExpected] = useState<string>("");
  const [lastGrade, setLastGrade] = useState<number | null>(null);
  const [lastGradeType, setLastGradeType] = useState<"written-exact" | "written-almost" | "written-wrong" | "mcq-exact" | "mcq-almost" | "mcq-wrong" | "skip" | null>(null);
  const [gradeImpact, setGradeImpact] = useState<{ ease: number; interval: number; repCount: number; due: Date; oldEase: number; oldInterval: number; oldRepCount: number } | null>(null);
  const [appealing, setAppealing] = useState<boolean>(false);
  const [appealResult, setAppealResult] = useState<{ approved: boolean; source: string; cached: boolean } | null>(null);
  const [streakHistory, setStreakHistory] = useState<Array<{ type: "written-exact" | "written-almost" | "written-wrong" | "mcq-exact" | "mcq-almost" | "mcq-wrong" | "skip"; repCount: number; ease: number; oldEase: number; grade: number; attemptNumber: number; interval: number; due: Date; masteryAfter?: number }>>([]);
  const [dbReviewHistory, setDbReviewHistory] = useState<Array<{ id: string; attemptNumber: number; grade: number; type: string; direction: string | null; oldEase: number; oldInterval: number; oldRepCount: number; masteryBefore: number | null; newEase: number; newInterval: number; newRepCount: number; masteryAfter: number | null; reviewedAt: string }>>([]);
  const [currentCardId, setCurrentCardId] = useState<string | null>(null);
  const [showStreakLegend, setShowStreakLegend] = useState(false);
  const [hoveredStreakIndex, setHoveredStreakIndex] = useState<number | null>(null);
  const searchParams = useSearchParams();
  const selectedLang = searchParams.get("lang") || "es";
  const [loading, setLoading] = useState<boolean>(true);
  const [sessionLog, setSessionLog] = useState<SessionEntry[]>([]);
  const [showSummary, setShowSummary] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const startingRepCountRef = useRef<number>(0); // Track starting repCount for attempt numbering

  async function load(allowReview: boolean = false) {
    setLoading(true);
    const params = new URLSearchParams();
    if (selectedLang) params.set("lang", selectedLang);
    if (!selectedAllSets && selectedDeckIds.length > 0) {
      params.set("deckIds", selectedDeckIds.join(","));
    }
    if (allowReview) {
      params.set("allowReview", "true");
    }
    const qs = params.toString() ? `?${params.toString()}` : "";
    
    const r = await fetch(withBasePath(`/api/next${qs}`));
    let c = await r.json();
    
    // If no card found and we weren't allowing review, try again with allowReview=true
    // This provides a smoother experience - automatically continue studying even if cards aren't due
    if (!c && !allowReview) {
      const reviewParams = new URLSearchParams();
      if (selectedLang) reviewParams.set("lang", selectedLang);
      if (!selectedAllSets && selectedDeckIds.length > 0) {
        reviewParams.set("deckIds", selectedDeckIds.join(","));
      }
      reviewParams.set("allowReview", "true");
      const reviewQs = reviewParams.toString() ? `?${reviewParams.toString()}` : "";
      const reviewR = await fetch(withBasePath(`/api/next${reviewQs}`));
      const reviewC = await reviewR.json();
      if (reviewC) {
        // Use the reviewed card instead
        c = reviewC;
      } else {
        // No cards at all, show "no cards" message
        setCard(null);
        setStreakHistory([]);
        setCurrentCardId(null);
        setLoading(false);
        return;
      }
    }
    
    // Verify the returned card matches the current filter
    if (c) {
      let cardMatchesFilter = true;
      if (selectedLang && c.lang !== selectedLang) {
        cardMatchesFilter = false;
      }
      if (!selectedAllSets) {
        // If specific decks are selected, card must belong to one of them
        if (!c.deckId || !selectedDeckIds.includes(c.deckId)) {
          cardMatchesFilter = false;
        }
      }
      // If card doesn't match filter, don't set it (will show "no cards" message)
      if (!cardMatchesFilter) {
        setCard(null);
        setStreakHistory([]);
        setCurrentCardId(null);
        setLoading(false);
        return;
      }
    }
    
    // Reset streak if it's a new card, but track the starting repCount for attempt numbering
    if (c && c.id !== currentCardId) {
      // Store the card's starting repCount so we can calculate correct attempt numbers
      // This ensures the chart shows the correct attempt number (e.g., if card was reviewed
      // 3 times before, the next review should be attempt #4, not #1)
      setStreakHistory([]);
      setCurrentCardId(c.id);
      startingRepCountRef.current = c.repCount;
      
      // Load review history from database
      const historyRes = await fetch(withBasePath(`/api/reviews?cardId=${c.id}`));
      if (historyRes.ok) {
        const history = await historyRes.json();
        setDbReviewHistory(history);
      } else {
        setDbReviewHistory([]);
      }
    }
    setCard(c || null);
    setAnswer("");
    setState("asking");
    setOptions([]);
    setLastCorrect(null);
    setLastAlmost(false);
    setAutoNextMs(4000);
    setRemainingMs(4000);
    setLastScore(null);
    setLastNormUser("");
    setLastNormExpected("");
    setLastGrade(null);
    setLastGradeType(null);
    setGradeImpact(null);
    setAppealResult(null);
    setLoading(false);
    // determine prompt side for this card (stable during this card unless user changes direction)
    const dir = direction === "random" ? (Math.random() < 0.5 ? "frontToBack" : "backToFront") : direction;
    setPromptSide(dir === "frontToBack" ? "front" : "back");
    if (timerId) {
      clearTimeout(timerId);
      setTimerId(null);
    }
    if (tickId) {
      clearInterval(tickId);
      setTickId(null);
    }
  }

  // Load decks filtered by selected language
  useEffect(() => {
    (async () => {
      const params = new URLSearchParams();
      if (selectedLang) params.set("lang", selectedLang);
      const r = await fetch(withBasePath(`/api/decks${params.toString() ? `?${params}` : ""}`));
      const j = await r.json();
      const filteredDecks = (j || []).map((deck: any) => ({
        id: deck.id,
        name: deck.name,
        lang: deck.lang,
        folderPath: deck.folderPath ?? null,
        cardCount: typeof deck.cardCount === 'number' ? deck.cardCount : (deck._count?.cards ?? 0),
      }));
      console.log("[practice] Loaded decks with counts:", filteredDecks);
      setDecks(filteredDecks);
    })();
  }, [selectedLang]);
  
  // Clean up invalid deck selections when language or decks change
  useEffect(() => {
    if (!selectedAllSets && selectedDeckIds.length > 0 && decks.length > 0) {
      const validDeckIds = decks.map(d => d.id);
      const invalidSelections = selectedDeckIds.filter(id => !validDeckIds.includes(id));
      if (invalidSelections.length > 0) {
        // Some selected decks are no longer valid, update selection
        const remainingValid = selectedDeckIds.filter(id => validDeckIds.includes(id));
        if (remainingValid.length === 0) {
          // No valid decks remain, switch to "all sets"
          setSelectedAllSets(true);
          setSelectedDeckIds([]);
        } else {
          // Keep only valid selections
          setSelectedDeckIds(remainingValid);
        }
      }
    }
  }, [decks, selectedAllSets, selectedDeckIds]);
  
  // Reload card when language changes (since language filter affects available cards)
  useEffect(() => {
    if (selectedLang) {
      // Clear current card and reload with new language filter
      setCard(null);
      setStreakHistory([]);
      setCurrentCardId(null);
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLang]);
  
  // Initial load
  useEffect(() => {
    load();
  }, []);

  // Refresh card when deck selection changes
  useEffect(() => {
    // Skip initial mount (handled by the useEffect above)
    // But we need to load if there's no card or if the card doesn't match
    let shouldLoad = true;
    
    if (card) {
      // Check if current card matches the selected decks and language
      let cardMatchesFilter = true;
      if (selectedLang && card.lang !== selectedLang) {
        cardMatchesFilter = false;
      }
      if (!selectedAllSets) {
        // If specific decks are selected, card must belong to one of them
        const cardInSelected = card.deckId ? selectedDeckIds.includes(card.deckId) : false;
        if (!card.deckId || !cardInSelected) {
          cardMatchesFilter = false;
        } else {
          // Card matches, no need to reload
          if (cardMatchesFilter) shouldLoad = false;
        }
      } else {
        // Card matches, no need to reload
        if (cardMatchesFilter) shouldLoad = false;
      }
      
      // If card doesn't match filter, clear it before loading
      if (!cardMatchesFilter) {
        setCard(null);
        setStreakHistory([]);
        setCurrentCardId(null);
      }
    }
    
    // Load a new card if needed
    if (shouldLoad) {
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAllSets, selectedDeckIds.join(",")]);

  // Keep promptSide in sync when the user changes direction mid-card
  useEffect(() => {
    if (!card) return;
    if (direction === "frontToBack") setPromptSide("front");
    else if (direction === "backToFront") setPromptSide("back");
    // if random, keep current promptSide for this card
  }, [direction, card?.id]);

  type Quality = 0 | 1 | 2 | 3 | 4 | 5;

  // Calculate SM-2 algorithm impact (matches server logic)
  function calculateSM2(params: { ease: number; interval: number; repCount: number }, q: number) {
    const { ease, interval, repCount } = params;
    let newEase = Math.max(1.3, ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    let newRep = q < 3 ? 0 : repCount + 1;
    let newInterval = 1;
    if (q < 3) newInterval = 1;
    else if (newRep === 1) newInterval = 1;
    else if (newRep === 2) newInterval = 6;
    else newInterval = Math.round(interval * newEase);
    const due = new Date();
    due.setDate(due.getDate() + newInterval);
    return {
      ease: newEase,
      interval: newInterval,
      repCount: newRep,
      due,
      oldEase: ease,
      oldInterval: interval,
      oldRepCount: repCount,
    };
  }

  // Calculate mastery percentage - use stored mastery if available, otherwise calculate
  function calculateMastery(c: { ease: number; interval: number; repCount: number; due?: Date; mastery?: number }) {
    // If card has stored mastery, use it (this is the new source of truth)
    if (c.mastery !== undefined && c.mastery !== null) {
      return c.mastery;
    }
    
    // Fallback: If card has never been reviewed (0 attempts), mastery is 0%
    if (c.repCount === 0) {
      return 0;
    }
    
    // Legacy calculation (for backwards compatibility)
    const dueDate = c.due ? new Date(c.due) : new Date();
    const daysOverdue = Math.max(0, (Date.now() - dueDate.getTime()) / 86400000);
    const freshness = Math.exp(-daysOverdue / Math.max(1, c.interval || 1));
    const base = Math.min(1, (c.repCount / 10) + Math.max(0, (c.ease - 1.3) / 3) * 0.5 + (c.interval / 60));
    return Math.max(0, Math.min(1, base * freshness));
  }

  async function grade(q: Quality, type: "written-exact" | "written-almost" | "written-wrong" | "mcq-exact" | "mcq-almost" | "mcq-wrong" | "skip") {
    if (!card) return;
    setSessionLog((log) => [...log, { cardId: card.id, front: card.front, back: card.back, lang: card.lang, type }]);
    // Calculate impact before grading
    const impact = calculateSM2(
      { ease: card.ease, interval: card.interval, repCount: card.repCount },
      q
    );
    
    // Get current mastery from card (or calculate if not available)
    const masteryBefore = card.mastery ?? 0;
    const perfectFrontToBack = card.perfectFrontToBack ?? 0;
    const perfectBackToFront = card.perfectBackToFront ?? 0;
    // Determine direction based on promptSide
    const reviewDirection = promptSide === "front" ? "frontToBack" : "backToFront";
    
    // Mastery will be calculated on the server, but we log what we know
    console.log("[mastery:progression]", {
      attemptNumber: startingRepCountRef.current + streakHistory.length + 1,
      type,
      grade: q,
      direction: reviewDirection,
      masteryBefore: Math.round(masteryBefore * 100) + "%",
      perfectCounts: {
        frontToBack: perfectFrontToBack,
        backToFront: perfectBackToFront,
      },
      directionality: (perfectFrontToBack >= 2 && perfectBackToFront >= 2) ? "bidirectional" :
                      ((perfectFrontToBack >= 1 && perfectBackToFront === 0) || (perfectFrontToBack === 0 && perfectBackToFront >= 1)) ? "1-directional (capped at 90%)" :
                      "neither",
      gravityTarget: type === "mcq-exact" || type === "mcq-almost" ? "60%" :
                     type === "written-almost" ? "80%" :
                     type === "written-exact" ? "100%" : null,
    });
    
    setLastGrade(q);
    setLastGradeType(type);
    setGradeImpact(impact);
    // Add to streak history with context
    // attemptNumber is the sequential attempt count, starting from the card's initial repCount
    // e.g., if card had 3 reviews before, and this is the first in this session, it's attempt #4
    setStreakHistory(prev => {
      const nextAttemptNumber = startingRepCountRef.current + prev.length + 1;
      return [...prev, { 
        type, 
        repCount: impact.repCount, 
        ease: impact.ease, 
        oldEase: impact.oldEase, 
        grade: q, 
        attemptNumber: nextAttemptNumber, 
        interval: impact.interval, 
        due: impact.due,
        // masteryAfter will be set after the API response
      }];
    });
    
    const gradeResponse = await fetch(withBasePath("/api/grade"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: card.id, q, type, direction: reviewDirection }),
    });
    if (gradeResponse.ok) {
      const gradeData = await gradeResponse.json();
      const masteryAfter = gradeData.mastery || 0;
      
      // Update local card state with new values including mastery
      setCard({
        ...card,
        ease: impact.ease,
        repCount: impact.repCount,
        interval: impact.interval,
        mastery: masteryAfter,
        perfectFrontToBack: gradeData.perfectFrontToBack,
        perfectBackToFront: gradeData.perfectBackToFront,
      });
      
      // Update the last item in streakHistory with masteryAfter
      setStreakHistory(prev => {
        if (prev.length === 0) return prev;
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...updated[updated.length - 1],
          masteryAfter,
        };
        return updated;
      });
      
      // Log the updated mastery after server calculation
      console.log("[mastery:updated]", {
        masteryAfter: Math.round(masteryAfter * 100) + "%",
        perfectCounts: {
          frontToBack: gradeData.perfectFrontToBack,
          backToFront: gradeData.perfectBackToFront,
        },
      });
      
      // Reload review history from database to include the new review
      const historyRes = await fetch(withBasePath(`/api/reviews?cardId=${card.id}`));
      if (historyRes.ok) {
        const history = await historyRes.json();
        setDbReviewHistory(history);
      }
    }
    // don't auto-load immediately; show review first
  }

  async function appealAnswer() {
    if (!card || !answer.trim()) return;
    setAppealing(true);
    setAppealResult(null);
    
    const userAnswer = answer;
    const expectedAns = expectedAnswer();
    
    try {
      // Determine answer language: if prompt is front (card.lang), answer is English
      // If prompt is back (English), answer is card.lang
      const answerLang = promptSide === "front" ? "en" : card.lang;
      
      const response = await fetch(withBasePath("/api/appeal"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userAnswer,
          expectedAnswer: expectedAns,
          lang: answerLang, // The language of the answer (not the card's language)
          cardId: card.id,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Appeal failed");
      }
      
      setAppealResult(result);
      if (result.approved) {
        // Remove the last incorrect entry from streakHistory before re-grading
        // This ensures we replace the wrong answer with the correct one, not add both
        setStreakHistory(prev => {
          if (prev.length > 0) {
            // Remove the last entry (the incorrect one)
            return prev.slice(0, -1);
          }
          return prev;
        });
        
        // Delete the last review from database (the incorrect one)
        // We'll delete the most recent review for this card
        if (dbReviewHistory.length > 0) {
          const lastReview = dbReviewHistory[dbReviewHistory.length - 1];
          try {
            await fetch(withBasePath(`/api/reviews?cardId=${card.id}&deleteId=${lastReview.id}`), { method: "DELETE" });
          } catch (err) {
            console.error("[appeal] Failed to delete review:", err);
          }
        }
        
        // Re-grade as correct (grade 5) - this will add the correct entry
        await grade(5, "written-exact");
        // Update the card's stats in memory (don't load a new card)
        // The grade API already updated the card in the database
        // We'll see the updated stats when the next card loads naturally
        // For now, just update the lastCorrect state to show it was correct
        setLastCorrect(true);
        setLastAlmost(false);
      }
    } catch (err: any) {
      setAppealResult({ approved: false, source: "error", cached: false });
      console.error("[appeal:error]", err?.message || "Unknown error");
    } finally {
      setAppealing(false);
    }
  }

  function normalizedWithDebug(s: string) {
    // Deterministic, engine-safe sanitizer
    let out = (s || "").trim().toLowerCase();
    const lower = out;
    // normalize Arabic-Indic digits (0660–0669, 06F0–06F9) → ASCII 0-9
    out = out.replace(/[\u0660-\u0669]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x0660 + 48));
    out = out.replace(/[\u06F0-\u06F9]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x06F0 + 48));
    // remove Arabic diacritics/tatweel explicitly
    out = out.replace(/[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g, "");
    const afterArabic = out;
    // remove NBSP and a small, explicit ASCII punctuation set
    out = out.replace(/[\u00A0.,!?:;"'()\-_/]/g, "");
    const afterPunct = out;
    // collapse spaces
    out = out.replace(/\s+/g, " ");
    // If the text is Latin-only (no Arabic letters), keep only a-z0-9 tokens to avoid weird symbols
    if (/[a-z]/.test(out) && !/[\u0600-\u06FF]/.test(out)) {
      out = (out.match(/[a-z0-9]+/g) || []).join(" ");
    }
    if (!out && /\S/.test(s)) {
      // fallback to simple lowercase if everything was stripped unexpectedly
      out = (s || "").trim().toLowerCase();
    }
    return { out, lower, afterArabic, afterPunct };
  }

  function normalized(s: string) { return normalizedWithDebug(s).out; }

  function levenshtein(a: string, b: string) {
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function fuzzyScore(aRaw: string, bRaw: string) {
    const a = normalized(aRaw);
    const b = normalized(bRaw);
    if (!a || !b) return 0;
    if (a === b) return 1;
    const dist = levenshtein(a, b);
    const maxLen = Math.max(a.length, b.length);
    return 1 - dist / maxLen; // 1 exact .. 0 far
  }

  // Common synonym pairs for English (case-insensitive matching)
  const SYNONYMS: Record<string, string[]> = {
    power: ["energy", "strength", "force"],
    energy: ["power", "strength"],
    car: ["automobile", "vehicle"],
    happy: ["glad", "pleased", "joyful"],
    big: ["large", "huge", "enormous"],
    small: ["tiny", "little", "mini"],
    fast: ["quick", "rapid", "swift"],
    slow: ["sluggish", "gradual"],
    good: ["nice", "fine", "great"],
    bad: ["poor", "terrible", "awful"],
    say: ["tell", "speak", "utter"],
    see: ["look", "watch", "view"],
    get: ["obtain", "receive", "acquire"],
    make: ["create", "build", "construct"],
    use: ["utilize", "employ", "apply"],
  };

  // Get all synonyms for a word (including the word itself)
  function getSynonyms(word: string): Set<string> {
    const lower = word.toLowerCase();
    const syns = new Set([lower]);
    if (SYNONYMS[lower]) {
      SYNONYMS[lower].forEach(s => syns.add(s.toLowerCase()));
    }
    // Also check reverse mapping
    for (const [key, values] of Object.entries(SYNONYMS)) {
      if (values.includes(lower)) {
        syns.add(key.toLowerCase());
        values.forEach(s => syns.add(s.toLowerCase()));
      }
    }
    return syns;
  }

  // Token Jaccard with synonym awareness
  function tokenJaccard(aRaw: string, bRaw: string) {
    const a = normalized(aRaw).trim();
    const b = normalized(bRaw).trim();
    if (!a || !b) return 0;
    const at = Array.from(new Set(a.split(/\s+/).filter(Boolean)));
    const bt = Array.from(new Set(b.split(/\s+/).filter(Boolean)));
    
    // Check direct matches
    const aSet = new Set(at);
    let directMatches = 0;
    for (const t of bt) {
      if (aSet.has(t)) directMatches++;
    }
    
    // Check synonym matches
    let synonymMatches = 0;
    const unmatchedB = bt.filter(t => !aSet.has(t));
    const unmatchedA = at.filter(t => !bt.includes(t));
    const matchedA = new Set<string>();
    
    for (const bToken of unmatchedB) {
      const bSyns = getSynonyms(bToken);
      for (const aToken of unmatchedA) {
        if (matchedA.has(aToken)) continue; // Already matched
        const aSyns = getSynonyms(aToken);
        // Check if any synonym overlaps
        for (const syn of bSyns) {
          if (aSyns.has(syn)) {
            synonymMatches++;
            matchedA.add(aToken);
            break;
          }
        }
        if (matchedA.has(aToken)) break; // Found match for this bToken
      }
    }
    
    const totalMatches = directMatches + synonymMatches;
    const union = new Set([...at, ...bt]).size || 1;
    return totalMatches / union;
  }

  function checkAnswer() {
    if (!card) return;
    const expected = expectedAnswer();
    // Prefer the controlled state, which is the source of truth for the input
    const stateValue = (answer ?? "");
    const fallbackRefValue = inputRef.current?.value ?? "";
    const effectiveRaw = stateValue.length ? stateValue : fallbackRefValue;
    const nu = normalizedWithDebug(effectiveRaw);
    const normUser = nu.out;
    const expectedAltsRaw = [expected, ...expected.split(/[\/,|]/g)].filter(Boolean);
    const expectedAlts = expectedAltsRaw.map((s) => normalized(s)).filter(Boolean);
    let best = 0;
    let bestExp = "";
    let bestTok = 0;
    for (const ne of expectedAlts) {
      const sc = fuzzyScore(normUser, ne);
      if (sc > best) { best = sc; bestExp = ne; }
      const tc = tokenJaccard(normUser, ne);
      if (tc > bestTok) bestTok = tc;
    }
    const exact = expectedAlts.some((ne) => ne === normUser);
    const isShort = normUser.length <= 4;
    const lvOk = isShort ? best >= 0.85 : best >= 0.7;
    const tokOk = bestTok >= 0.6;
    const correct = exact || lvOk || tokOk;
    const almost = !correct && (best >= 0.4 || bestTok >= 0.4);
    setState("checked");
    setLastCorrect(correct);
    setLastAlmost(almost);
    setLastScore(best);
    setLastNormUser(normUser);
    setLastNormExpected(bestExp || expectedAlts[0] || "");
    try {
      console.debug("[practice:typed]", { rawUser: effectiveRaw, rawExpected: expected, normUser, normExpected: bestExp || expectedAlts[0] || "", lvScore: best, tokScore: bestTok, exact, isShort, almost, steps: nu });
      if (!effectiveRaw) console.warn("[practice] Empty raw user input when checking (likely due to Fast Refresh).");
    } catch {}
    const gradeType = correct ? "written-exact" : almost ? "written-almost" : "written-wrong";
    // Boost "almost" answers to grade 4 (slight boost) instead of grade 3 (slight penalty)
    grade(correct ? 5 : almost ? 4 : 1, gradeType);
    if (autoAdvance) startAutoNext();
  }

  async function loadOptions() {
    if (!card || !card.deckId) {
      setState("mc");
      setOptions([]);
      return;
    }
    const field = promptSide === "front" ? "back" : "front";
    const r = await fetch(withBasePath(`/api/options?deckId=${encodeURIComponent(card.deckId)}&excludeId=${encodeURIComponent(card.id)}&n=3&field=${field}`));
    const others: string[] = await r.json();
    const correct = expectedAnswer();
    const all = [correct, ...others].slice(0, 4);
    // shuffle
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    setOptions(all);
    setState("mc");
  }

  function startAutoNext() {
    if (timerId) clearTimeout(timerId);
    if (tickId) clearInterval(tickId);
    setRemainingMs(autoNextMs);
    const started = Date.now();
    const id = setTimeout(() => {
      if (autoAdvance) load();
    }, autoNextMs);
    setTimerId(id);
    const t = setInterval(() => {
      const elapsed = Date.now() - started;
      const left = Math.max(0, autoNextMs - elapsed);
      setRemainingMs(left);
    }, 50);
    setTickId(t);
  }

  useEffect(() => {
    if (state === "checked" && autoAdvance) {
      startAutoNext();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, autoAdvance, autoNextMs]);

  // Auto-focus input field when card loads and state is "asking"
  useEffect(() => {
    if (state === "asking" && card && inputRef.current) {
      inputRef.current.focus();
    }
  }, [state, card]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (state === "asking") {
        if (e.key === "Enter") {
          e.preventDefault();
          checkAnswer();
        }
      } else if (state === "mc") {
        const idx = parseInt(e.key, 10);
        if (!isNaN(idx) && idx >= 1 && idx <= options.length) {
          const chosen = options[idx - 1];
          const normChosen = normalized(chosen);
          const normExpected = normalized(expectedAnswer());
          const score = fuzzyScore(normChosen, normExpected);
          const tokScore = tokenJaccard(normChosen, normExpected);
          const correct = normChosen === normExpected;
          const almost = !correct && (score >= 0.4 || tokScore >= 0.4);
          setAnswer(chosen);
          setState("checked");
          setLastCorrect(correct);
          setLastAlmost(almost);
          setLastScore(score);
          setLastNormUser(normChosen);
          setLastNormExpected(normExpected);
          try {
            console.debug("[practice:mcq-key]", { rawUser: chosen, rawExpected: expectedAnswer(), normUser: normChosen, normExpected, score, tokScore, almost });
          } catch {}
          const gradeType = correct ? "mcq-exact" : almost ? "mcq-almost" : "mcq-wrong";
          grade(correct ? 4 : almost ? 3 : 1, gradeType);
          if (autoAdvance) startAutoNext();
        }
      } else if (state === "checked") {
        if (e.key === "Enter") load();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, options, card]);

  if (loading) {
    return (
      <div className="rounded-xl bg-white p-8 shadow-sm ring-1 ring-slate-200 text-center text-slate-500 font-medium">
        Loading practice cards...
      </div>
    );
  }

  const restartSession = () => {
    setSessionLog([]);
    setShowSummary(false);
  };

  if (showSummary && sessionLog.length > 0) {
    return (
      <SessionSummary
        entries={sessionLog}
        onContinue={card ? () => setShowSummary(false) : undefined}
        onRestart={restartSession}
        onClose={card ? () => setShowSummary(false) : undefined}
      />
    );
  }

  if (!card) {
    const LANG_MAP: Record<string, string> = { es: "Spanish", ar: "Arabic", hi: "Hindi", zh: "Chinese", fr: "French" };
    const langName = LANG_MAP[selectedLang] || selectedLang;
    const totalCardsInLang = decks.reduce((acc, d) => acc + (d.cardCount || 0), 0);
    const isSelectedDecksEmpty = !selectedAllSets && selectedDeckIds.length > 0 && 
      decks.filter(d => selectedDeckIds.includes(d.id)).reduce((acc, d) => acc + (d.cardCount || 0), 0) === 0;

    const showEmptyState = totalCardsInLang === 0 || isSelectedDecksEmpty || decks.length === 0;

    if (showEmptyState) {
      return (
        <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 grid gap-4">
          <div className="grid gap-2">
            <div className="text-lg font-medium">
              {isSelectedDecksEmpty 
                ? "No cards available in selected set(s)" 
                : `No cards available for ${langName}`}
            </div>
            <div className="text-sm text-slate-600">
              {isSelectedDecksEmpty
                ? "There are no flashcards available in the selected deck(s). Select different sets or add new cards."
                : `There are no flashcards available for ${langName}. You can add new cards or switch to a different language.`}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/cards?lang=${selectedLang}`} className="inline-flex rounded-md bg-slate-900 text-white px-4 py-2 text-sm hover:bg-slate-800 font-medium">
              Add cards
            </Link>
          </div>
        </div>
      );
    }

    return (
      <div className="grid gap-4">
      {sessionLog.length > 0 && <SessionSummary entries={sessionLog} onRestart={restartSession} />}
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 grid gap-4">
        <div className="grid gap-2">
          <div className="text-lg font-medium">You've completed all due cards in {langName}! 🎉</div>
          <div className="text-sm text-slate-600">Great job! You can study again to reinforce what you've learned, or add new cards to expand your vocabulary.</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button 
            onClick={() => load(true)}
            className="inline-flex rounded-md bg-slate-900 text-white px-4 py-2 text-sm hover:bg-slate-800 font-medium"
          >
            Study again
          </button>
          <Link href={`/cards?lang=${selectedLang}`} className="inline-flex rounded-md border border-slate-300 bg-white text-slate-700 px-4 py-2 text-sm hover:bg-slate-50 font-medium">
            Add cards
          </Link>
        </div>
        <div className="text-xs text-slate-500 pt-2 border-t border-slate-200">
          Tip: You can also select different sets above to practice other cards.
        </div>
      </div>
      </div>
    );
  }

  const promptText = promptSide === "front" ? card.front : card.back;
  const expectedAnswer = () => (promptSide === "front" ? card.back : card.front);
  const LANGS: Record<string, string> = { es: "Spanish", ar: "Arabic", hi: "Hindi", zh: "Chinese", fr: "French" };
  const expectedLangLabel = promptSide === "front" ? "English" : (LANGS[card.lang] || card.lang);
  const clampPct = (v: number) => Math.max(0, Math.min(100, v));

  function getTypeLabel(type: string): string {
    switch (type) {
      case "written-exact": return "correct (free field)";
      case "written-almost": return "almost (free field)";
      case "written-wrong": return "wrong (free field)";
      case "mcq-exact": return "correct (MCQ)";
      case "mcq-almost": return "almost (MCQ)";
      case "mcq-wrong": return "wrong (MCQ)";
      case "skip": return "skipped";
      default: return "unknown";
    }
  }

  const masteryBefore =
    gradeImpact && lastGrade !== null
      ? calculateMastery({
          ease: gradeImpact.oldEase,
          interval: gradeImpact.oldInterval,
          repCount: gradeImpact.oldRepCount,
          due: new Date(),
        })
      : null;

  const masteryAfter =
    gradeImpact && lastGrade !== null
      ? calculateMastery({
          ease: gradeImpact.ease,
          interval: gradeImpact.interval,
          repCount: gradeImpact.repCount,
          due: gradeImpact.due,
        })
      : null;

  // Highlight deviations between user answer and expected answer (smart alternative matching)
  function renderUserAnswerWithDiff() {
    const rawUser = answer || "";
    if (!rawUser) return "(empty)";

    const expected = expectedAnswer();

    // For MCQ answers we just show the raw text without diff highlighting
    if (lastGradeType?.startsWith("mcq")) {
      return rawUser;
    }

    const normStr = (s: string) =>
      s.trim().toLowerCase().replace(/[.,!?;:()[\]'"]/g, "");

    const normUser = normStr(rawUser);

    // Extract slash/comma/semicolon alternative answers (e.g. "stove / oven")
    const alternatives = expected
      .split(/[/;,]/)
      .map((a) => a.trim())
      .filter(Boolean);

    // 1. If user answer is an exact match for ANY alternative -> 0 typos, no red text
    for (const alt of alternatives) {
      if (normStr(alt) === normUser) {
        return rawUser;
      }
    }

    // Also check parenthetical alternatives like "air conditioner (AC)" -> "ac"
    const parenMatches = expected.match(/\(([^)]+)\)/g);
    if (parenMatches) {
      for (const pm of parenMatches) {
        const inner = pm.replace(/[()]/g, "");
        if (normStr(inner) === normUser) {
          return rawUser;
        }
      }
    }

    // 2. Select the best matching target alternative to diff against
    let bestTarget = expected;
    if (alternatives.length > 1) {
      let maxScore = -1;
      for (const alt of alternatives) {
        const score = fuzzyScore(normUser, normStr(alt));
        if (score > maxScore) {
          maxScore = score;
          bestTarget = alt;
        }
      }
    }

    // If answer was marked correct or approved, and matches best target -> no red
    if (lastCorrect && normStr(bestTarget) === normUser) {
      return rawUser;
    }

    // Split on spaces but keep the spaces as separate tokens so we preserve formatting
    const userTokens = rawUser.split(/(\s+)/);
    const expectedWords = bestTarget.trim().split(/\s+/);

    // Helper to normalize a word for comparison (ignore case and basic punctuation)
    const normWord = (w: string) =>
      w.replace(/[.,!?;:()[\]'"]/g, "").toLowerCase();

    let wordIndex = 0;

    return userTokens.map((token, idx) => {
      // If it's just whitespace, render as-is
      if (!token || token.trim() === "") {
        return (
          <span key={idx}>
            {token}
          </span>
        );
      }

      const expectedWord = expectedWords[wordIndex] ?? "";
      const isDifferent =
        normWord(token) !== "" && normWord(token) !== normWord(expectedWord);

      // Only advance the expected word index for non-space tokens
      wordIndex += 1;

      return (
        <span
          key={idx}
          className={
            isDifferent
              ? "text-red-700 underline decoration-red-400"
              : undefined
          }
        >
          {token}
        </span>
      );
    });
  }

  const beforePct = masteryBefore !== null ? Math.round(masteryBefore * 100) : 0;
  const afterPct = masteryAfter !== null ? Math.round(masteryAfter * 100) : 0;

  return (
    <div className="grid gap-4">
      {/* Practice settings card */}
      <MotionCard className="rounded-2xl bg-white/90 p-4 ring-1 ring-slate-100 shadow-sm grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-medium text-slate-700">Practice settings</div>
          {sessionLog.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSummary(true)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 min-h-[36px]"
            >
              End session ({sessionLog.length})
            </button>
          )}
        </div>
        
        {/* Top row: Tags and Direction */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            {selectedAllSets ? (
              <>
                <span className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-slate-900 text-white px-3 py-1.5 text-sm font-medium">
                  All my Sets
                </span>
                {!showSearchBar && !deckSearch && (
                  <button
                    onClick={() => setShowSearchBar(true)}
                    className="flex items-center justify-center w-8 h-8 rounded-md border border-slate-300 hover:bg-slate-100 text-slate-600 transition-colors"
                    aria-label="Search sets"
                  >
                    <Search className="h-4 w-4" />
                  </button>
                )}
              </>
            ) : (
              <>
                {selectedDeckIds.map(id => {
                  const d = decks.find(dd => dd.id === id);
                  if (!d) return null;
                  return (
                    <span key={id} className="inline-flex items-center gap-2 rounded-full bg-slate-900 text-white px-3 py-1.5 text-sm font-medium">
                      {d.name}
                      <button
                        className="ml-1 rounded-full px-1 hover:bg-white/20 transition-colors"
                        aria-label={`Remove ${d.name}`}
                        onClick={() => {
                          const newDeckIds = selectedDeckIds.filter(x => x !== id);
                          setSelectedDeckIds(newDeckIds);
                          if (newDeckIds.length === 0) {
                            setSelectedAllSets(true);
                          }
                          // useEffect will handle loading when selectedDeckIds changes
                        }}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
                <button
                  onClick={() => setShowSearchBar(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-1.5 text-sm font-medium transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </>
            )}
          </div>
          
          {/* Direction dropdown */}
          {card && (
            <div className="flex items-center gap-2 text-xs">
              <label className="text-slate-600">Direction</label>
              <select className="rounded border-slate-300 shadow-sm text-sm" value={direction} onChange={(e) => setDirection(e.target.value as any)}>
                {(() => {
                  const L = ({ es: "Spanish", ar: "Arabic", hi: "Hindi", zh: "Chinese", fr: "French" } as any)[card.lang] || card.lang;
                  const EN = "English";
                  return (
                    <>
                      <option value="random">{`${EN} ↔ ${L}`}</option>
                      <option value="frontToBack">{`${L} → ${EN}`}</option>
                      <option value="backToFront">{`${EN} → ${L}`}</option>
                    </>
                  );
                })()}
              </select>
            </div>
          )}
        </div>
        
        {/* Search bar (collapsed by default, shown when + Add is clicked or search icon is clicked) */}
        {(showSearchBar || deckSearch) && (
        <div className="relative">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
                className="w-full pl-10 pr-4 rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400"
            placeholder="Search and select sets…"
            value={deckSearch}
            onFocus={() => setShowDeckDropdown(true)}
                onBlur={() => {
                  // Collapse search bar if empty when it loses focus
                  if (!deckSearch) {
                    setTimeout(() => {
                      setShowSearchBar(false);
                      setShowDeckDropdown(false);
                    }, 200); // Small delay to allow dropdown clicks
                  }
                }}
            onChange={(e) => {
              setDeckSearch(e.target.value);
              setShowDeckDropdown(true);
            }}
                autoFocus
          />
            </div>
          {showDeckDropdown && (
            <div className="absolute z-10 mt-1 w-full rounded-md border bg-white shadow">
              <button
                className="w-full text-left px-3 py-2 hover:bg-slate-50 text-sm"
                onClick={() => {
                  setSelectedAllSets(true);
                  setSelectedDeckIds([]);
                  setShowDeckDropdown(false);
                  setDeckSearch("");
                    setShowSearchBar(false);
                  // useEffect will handle loading when selectedAllSets/selectedDeckIds changes
                }}
              >
                All my Sets
              </button>
              <FolderPicks
                decks={decks}
                onPick={(ids) => {
                  
                    setSelectedAllSets(false);
                    setSelectedDeckIds(ids);
                    setShowDeckDropdown(false);
                    setDeckSearch("");
                    setShowSearchBar(false);
                  
                }}
              />
              <div className="border-t" />
              <div className="max-h-64 overflow-auto">
                {decks.length === 0 ? (
                  <div className="px-3 py-4 text-sm text-slate-500 text-center">
                    No decks available for {selectedLang ? `this language` : "the selected language"}
                  </div>
                ) : (
                  <>
                {decks
                  .filter(d => !deckSearch || d.name.toLowerCase().includes(deckSearch.toLowerCase()))
                  .map(d => (
                    <button
                      key={d.id}
                          className="w-full text-left px-3 py-2 hover:bg-slate-50 text-sm flex items-center justify-between"
                      onClick={() => {
                        setSelectedAllSets(false);
                        setSelectedDeckIds(prev => prev.includes(d.id) ? prev : [...prev, d.id]);
                        setShowDeckDropdown(false);
                        setDeckSearch("");
                              setShowSearchBar(false);
                            // useEffect will handle loading when selectedDeckIds changes
                      }}
                    >
                          <span>{d.name}</span>
                          <span className="text-slate-400 text-xs ml-2">{typeof d.cardCount === 'number' ? d.cardCount : 0} cards</span>
                    </button>
                  ))}
                {decks.filter(d => !deckSearch || d.name.toLowerCase().includes(deckSearch.toLowerCase())).length === 0 && (
                  <div className="px-3 py-2 text-sm text-slate-500">No matches</div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
        )}
      </MotionCard>

      {/* Main practice card */}
      <MotionCard className="rounded-2xl bg-white/90 p-6 shadow-sm ring-1 ring-slate-100 grid gap-5">
      <div className="flex items-center gap-3">
        <div className="flex-1">
      <div className="text-3xl font-semibold tracking-tight" dir={card.lang === "ar" && promptSide === "front" ? "rtl" : undefined}>
        {promptText}
          </div>
          {card.deckName && (
            <div className="text-xs text-slate-500 mt-1">
              From: {card.deckName}
            </div>
          )}
        </div>
        <PronunciationButton 
          text={promptText} 
          lang={promptSide === "front" ? card.lang : "en"} 
        />
      </div>

      {state === "asking" && (
        <div className="grid gap-3">
          <input
            ref={inputRef}
            className="rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400"
            placeholder={`Type your answer in ${expectedLangLabel}`}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            onCompositionEnd={(e) => setAnswer(e.currentTarget.value)}
            dir={card.lang === "ar" && promptSide === "back" ? "rtl" : undefined}
          />
          <div className="flex gap-2">
            <button className="rounded-md bg-slate-900 text-white px-4 py-2 text-sm hover:bg-slate-800 w-28" onClick={checkAnswer}>Check</button>
            <button className="rounded-md border px-4 py-2 text-sm hover:bg-slate-50" onClick={loadOptions}>Multiple choice</button>
            <button
              className="rounded-md border px-4 py-2 text-sm hover:bg-slate-50"
              onClick={() => { setState("checked"); setLastCorrect(false); setLastAlmost(false); if (!answer) setAnswer("(skipped)"); grade(0, "skip"); startAutoNext(); }}
            >
              I don't know
            </button>
          </div>
        </div>
      )}

      {state === "mc" && (
        <div className="grid gap-3">
          <div className="grid sm:grid-cols-2 gap-2">
            {options.map((opt, i) => (
              <button
                key={opt}
                onClick={() => {
                  const exp = expectedAnswer();
                  const normOpt = normalized(opt);
                  const normExp = normalized(exp);
                  const score = fuzzyScore(normOpt, normExp);
                  const tokScore = tokenJaccard(normOpt, normExp);
                  const correct = normOpt === normExp;
                  const almost = !correct && (score >= 0.4 || tokScore >= 0.4);
                  setAnswer(opt);
                  setState("checked");
                  setLastCorrect(correct);
                  setLastAlmost(almost);
                  setLastScore(score);
                  setLastNormUser(normOpt);
                  setLastNormExpected(normExp);
                  try {
                    console.debug("[practice:mcq]", { rawUser: opt, rawExpected: exp, normUser: normOpt, normExpected: normExp, score, tokScore, almost });
                  } catch {}
                  const gradeType = correct ? "mcq-exact" : almost ? "mcq-almost" : "mcq-wrong";
                  grade(correct ? 4 : almost ? 3 : 1, gradeType);
                  if (autoAdvance) startAutoNext();
                }}
                className="relative rounded-md border px-3 py-2 text-left hover:bg-slate-50"
              >
                <span className="absolute -top-2 -left-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-white/90 text-[10px] opacity-70">{i+1}</span>
                <span className="pl-3 block">{opt}</span>
              </button>
            ))}
          </div>
          <button className="justify-self-start rounded-md border px-4 py-2 text-sm hover:bg-slate-50" onClick={() => setState("asking")}>Back</button>
        </div>
      )}

      {state === "checked" && (
        <div className="grid gap-3">
          <div className="grid gap-3">
            <div>
              <div className="text-sm font-medium text-slate-700 mb-2">Your answer</div>
              <div className={`rounded-md p-4 text-base font-medium flex items-center justify-between gap-3 ${
                lastGradeType?.startsWith("mcq") 
                  ? "bg-blue-50 ring-2 ring-blue-200" 
                  : "bg-white ring-2 ring-slate-300"
              }`}>
                <span className="flex-1">
                  {renderUserAnswerWithDiff()}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {lastGradeType?.startsWith("mcq") && (
                    <span className="bg-blue-500 text-white text-[10px] px-2 py-0.5 rounded-full font-medium">
                      MCQ
                    </span>
                  )}
                  <div className={`flex items-center gap-2 text-sm font-medium ${
                    lastCorrect ? "text-green-700" : lastAlmost ? "text-amber-600" : "text-red-700"
                  }`}>
            {lastCorrect ? <CheckCircle2 className="h-4 w-4" /> : lastAlmost ? <AlertCircle className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
            <span>{lastCorrect ? "Correct" : lastAlmost ? "Almost there" : "Incorrect"}</span>
          </div>
                </div>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 mb-1">Expected answer</div>
              <div className="flex items-center gap-2">
                <div className="rounded-md bg-slate-50 p-3 ring-1 ring-slate-200 text-sm flex-1">{expectedAnswer()}</div>
                <PronunciationButton 
                  text={expectedAnswer()} 
                  lang={promptSide === "front" ? "en" : card.lang} 
                />
              </div>
            </div>
          </div>
          {!lastCorrect && answer.trim() && (
            <div className="flex items-center gap-2">
              <button
                className="rounded-md border border-blue-300 bg-blue-50 text-blue-700 px-3 py-1.5 text-sm hover:bg-blue-100 disabled:opacity-50"
                onClick={appealAnswer}
                disabled={appealing}
              >
                {appealing ? "Checking..." : "Appeal (meaning is similar)"}
              </button>
              {appealResult && (
                <span className={`text-xs ${appealResult.approved ? "text-green-600" : "text-red-600"}`}>
                  {appealResult.approved
                    ? `✓ Approved (${appealResult.source}${appealResult.cached ? ", cached" : ""})`
                    : `✗ Not approved (${appealResult.source})`}
                </span>
              )}
            </div>
          )}
          {gradeImpact && lastGrade !== null && lastGradeType && card && (() => {
            // Only show current session attempts - we can't accurately reconstruct historical attempts
            // Combine database history with current session
            const fullStreakHistory: Array<{ type: "written-exact" | "written-almost" | "written-wrong" | "mcq-exact" | "mcq-almost" | "mcq-wrong" | "skip"; attemptNumber: number }> = [
              ...dbReviewHistory.map(r => ({
                type: r.type as "written-exact" | "written-almost" | "written-wrong" | "mcq-exact" | "mcq-almost" | "mcq-wrong" | "skip",
                attemptNumber: r.attemptNumber
              })),
              ...streakHistory.map(s => ({
                type: s.type,
                attemptNumber: s.attemptNumber
              }))
            ];
            // Remove duplicates (current session might overlap with DB if already saved)
            const uniqueHistory = fullStreakHistory.filter((item, idx, arr) => 
              arr.findIndex(i => i.attemptNumber === item.attemptNumber) === idx
            );
            
            return (
              <div className="rounded-md bg-slate-50 p-3 ring-1 ring-slate-200 space-y-4">
                {/* Streak visualization */}
                {uniqueHistory.length > 0 && (
                <div>
                    <div className="flex items-center justify-between mb-2">
                      <div className="text-xs text-slate-500">Streak</div>
                      <div className="relative">
                        <button
                          className="text-slate-400 hover:text-slate-600 transition-colors"
                          onMouseEnter={() => setShowStreakLegend(true)}
                          onMouseLeave={() => setShowStreakLegend(false)}
                        >
                          <HelpCircle className="h-3.5 w-3.5" />
                        </button>
                        {showStreakLegend && (
                          <div className="absolute right-0 top-6 z-20 w-56 bg-white rounded-md border border-slate-200 shadow-lg p-3 text-xs">
                            <div className="font-semibold text-slate-700 mb-2">Answer Types</div>
                            <div className="space-y-2">
                              <div className="flex items-center gap-2">
                                <div className="w-5 h-5 rounded-full bg-red-500 flex-shrink-0" style={{ backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(255,255,255,0.3) 2px, rgba(255,255,255,0.3) 4px)" }} />
                                <span className="text-slate-600">Wrong / I don't know</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="w-5 h-5 rounded-full bg-yellow-500 flex-shrink-0" style={{ backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(255,255,255,0.3) 2px, rgba(255,255,255,0.3) 4px)" }} />
                                <span className="text-slate-600">Correct / Almost (MCQ)</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="w-5 h-5 rounded-full bg-green-500 flex-shrink-0" />
                                <span className="text-slate-600">Almost (Free field)</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="w-5 h-5 rounded-full bg-green-600 flex-shrink-0 relative">
                                  <svg className="absolute inset-0 m-auto w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                  </svg>
                                </div>
                                <span className="text-slate-600">Correct (Free field)</span>
                              </div>
                            </div>
                    </div>
                  )}
                </div>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      {uniqueHistory.map((item, idx) => {
                      const isRed = item.type === "written-wrong" || item.type === "mcq-wrong" || item.type === "skip";
                      const isYellow = item.type === "mcq-exact" || item.type === "mcq-almost";
                      const isGreenAlmost = item.type === "written-almost";
                      const isGreenExact = item.type === "written-exact";
                      const typeLabel = getTypeLabel(item.type);
                      
                      return (
                        <div
                          key={idx}
                          className="relative"
                          onMouseEnter={() => setHoveredStreakIndex(idx)}
                          onMouseLeave={() => setHoveredStreakIndex(null)}
                        >
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                              isRed
                                ? "bg-red-500"
                                : isYellow
                                ? "bg-yellow-500"
                                : isGreenAlmost
                                ? "bg-green-500"
                                : isGreenExact
                                ? "bg-green-600"
                                : "bg-slate-300"
                            }`}
                            style={
                              isRed || isYellow
                                ? { backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(255,255,255,0.3) 2px, rgba(255,255,255,0.3) 4px)" }
                                : {}
                            }
                          >
                            {isGreenExact && (
                              <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                              </svg>
                  )}
                </div>
                          {hoveredStreakIndex === idx && (
                            <div className="absolute top-10 left-1/2 transform -translate-x-1/2 z-10 bg-slate-900 text-white text-[10px] rounded px-2 py-1 shadow-lg whitespace-nowrap">
                              {typeLabel}
                    </div>
                  )}
                </div>
                      );
                      })}
                </div>
              </div>
                )}
                
                {/* Progression chart */}
                <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs text-slate-500">Progression</div>
                  <div className="text-[10px] text-slate-400 italic">
                    As your mastery increases, the card becomes easier and you'll see it less often
                  </div>
                </div>
                <div className="h-48 bg-white rounded border border-slate-200 p-4">
                  {(() => {
                    // Build chart points from database history + current session
                    const allPoints: Array<{ attemptNumber: number; mastery: number; ease: number; oldEase?: number; type?: string; grade?: number; repCount?: number; isStart: boolean; isCurrent: boolean }> = [];
                    
                    // Always start from attempt 0 with 0% mastery
                    allPoints.push({ 
                      attemptNumber: 0, 
                      mastery: 0, 
                      ease: 2.5, 
                      isStart: true, 
                      isCurrent: false 
                    });
                    
                    // Add all historical attempts from database
                    const lastDbAttemptNumber = dbReviewHistory.length > 0 
                      ? Math.max(...dbReviewHistory.map(r => r.attemptNumber)) 
                      : -1;
                    
                    dbReviewHistory.forEach((review, idx) => {
                      // Use stored masteryAfter from review history (new source of truth)
                      // For the most recent DB review, fall back to card.mastery if masteryAfter is null
                      const isMostRecent = review.attemptNumber === lastDbAttemptNumber;
                      const mastery = review.masteryAfter ?? (isMostRecent ? (card?.mastery ?? 0) : 0);
                      
                      console.log("[mastery:chart-point]", {
                        attemptNumber: review.attemptNumber,
                        type: review.type,
                        grade: review.grade,
                        direction: review.direction,
                        masteryBefore: review.masteryBefore ? Math.round(review.masteryBefore * 100) + "%" : "N/A",
                        masteryAfter: Math.round(mastery * 100) + "%",
                        source: review.masteryAfter !== null && review.masteryAfter !== undefined ? "db" : 
                                (isMostRecent && card?.mastery !== undefined) ? "card" : "default(0)",
                        change: review.masteryBefore !== null && review.masteryBefore !== undefined 
                          ? Math.round((mastery - review.masteryBefore) * 100) + "%" 
                          : "N/A"
                      });
                      
                      allPoints.push({
                        attemptNumber: review.attemptNumber,
                        mastery,
                        ease: review.newEase,
                        oldEase: review.oldEase,
                        type: review.type,
                        grade: review.grade,
                        repCount: review.newRepCount,
                        isStart: false,
                        isCurrent: false
                      });
                    });
                    
                    // Add current session attempts that haven't been saved to DB yet
                    // Filter out any that might already be in DB (by attemptNumber)
                    const dbAttemptNumbers = new Set(dbReviewHistory.map(r => r.attemptNumber));
                    streakHistory.forEach((s, idx) => {
                      if (!dbAttemptNumbers.has(s.attemptNumber)) {
                        // Use masteryAfter from streakHistory if available (from API response),
                        // otherwise use current card's mastery, otherwise calculate
                        const mastery = s.masteryAfter ?? card?.mastery ?? calculateMastery({
                          ease: s.ease,
                          interval: s.interval,
                          repCount: s.repCount,
                          due: new Date()
                        });
                        
                        console.log("[mastery:chart-point]", {
                          attemptNumber: s.attemptNumber,
                          type: s.type,
                          grade: s.grade,
                          mastery: Math.round(mastery * 100) + "%",
                          source: s.masteryAfter !== undefined ? "streakHistory" : 
                                  card?.mastery !== undefined ? "card" : "calculated"
                        });
                        
                        // Mark the last item in streakHistory as current (most recent review)
                        const isCurrent = idx === streakHistory.length - 1;
                        allPoints.push({
                          attemptNumber: s.attemptNumber,
                          mastery,
                          ease: s.ease,
                          oldEase: s.oldEase,
                          type: s.type,
                          grade: s.grade,
                          repCount: s.repCount,
                          isStart: false,
                          isCurrent
                        });
                      }
                    });
                    
                    // Sort by attemptNumber to ensure correct order
                    allPoints.sort((a, b) => a.attemptNumber - b.attemptNumber);
                    
                    // Calculate max attempts - ensure we show at least up to the last attempt
                    const maxAttemptNumber = allPoints.length > 0 ? Math.max(...allPoints.map(p => p.attemptNumber)) : 0;
                    const maxAttempts = Math.max(10, maxAttemptNumber);
                    const maxMastery = Math.max(1, ...allPoints.map(p => p.mastery));
                    
                    // Custom tooltip component
                    const CustomTooltip = ({ active, payload }: any) => {
                      if (!active || !payload || !payload[0]) return null;
                      const data = payload[0].payload;
                      const prevPoint = allPoints.find(p => p.attemptNumber === data.attemptNumber - 1);
                      const masteryChange = prevPoint ? (data.mastery - prevPoint.mastery) : (data.isStart ? null : data.mastery);
                      const typeLabel = data.type ? getTypeLabel(data.type) : null;
                      const repLabel = data.isStart ? "Start" : `Attempt #${data.attemptNumber}`;
                      
                      return (
                        <div className="bg-slate-900 text-white text-[10px] rounded px-2 py-1.5 shadow-xl">
                          <div className="font-semibold">{repLabel}</div>
                          {typeLabel && <div>{typeLabel}</div>}
                          <div>Mastery: {Math.round(data.mastery * 100)}%</div>
                          {masteryChange !== null && masteryChange !== 0 && (
                            <div className={masteryChange > 0 ? "text-green-300" : "text-red-300"}>
                              {masteryChange > 0 ? "+" : ""}{Math.round(masteryChange * 100)}%
              </div>
                          )}
            </div>
                      );
                    };
                    
                    // Get color based on answer type (matching streak colors)
                    const getDotColor = (type: string | null | undefined, isCurrent: boolean) => {
                      if (!type) return "#3b82f6"; // default blue
                      
                      const isRed = type === "written-wrong" || type === "mcq-wrong" || type === "skip";
                      const isYellow = type === "mcq-exact" || type === "mcq-almost";
                      const isGreenAlmost = type === "written-almost";
                      const isGreenExact = type === "written-exact";
                      
                      if (isRed) return "#ef4444"; // red-500
                      if (isYellow) return "#eab308"; // yellow-500
                      if (isGreenAlmost) return "#22c55e"; // green-500
                      if (isGreenExact) return "#16a34a"; // green-600 (darker green)
                      return "#3b82f6"; // default blue
                    };
                    
                    // Custom dot component with color based on answer type
                    const ColoredDot = (props: any) => {
                      const { cx, cy, payload, isCurrent } = props;
                      if (payload.isStart) return null;
                      
                      const color = getDotColor(payload.type, isCurrent);
                      const r = isCurrent ? 5 : 3.5;
                      const strokeWidth = isCurrent ? 2 : 1.5;
                      
                      // For written-exact, use darker green
                      const isWrittenExact = payload.type === "written-exact";
                      
                      return (
                        <g>
                          <circle cx={cx} cy={cy} r={r} fill={color} stroke="#fff" strokeWidth={strokeWidth} />
                          {isWrittenExact && (
                            <path
                              d={`M ${cx - 2.5} ${cy} L ${cx - 0.5} ${cy + 2} L ${cx + 2.5} ${cy - 2}`}
                              stroke="#fff"
                              strokeWidth={1.5}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              fill="none"
                            />
                          )}
                        </g>
                      );
                    };
                    
                    // Use a key based on card ID and attempt count to force fresh animation
                    // This ensures animation always starts from the beginning
                    const chartKey = `${card?.id || 'no-card'}-${allPoints.length}`;
                    
                    return (
                      <ResponsiveContainer minWidth={0} minHeight={160} width="100%" height="100%">
                        <LineChart 
                          key={chartKey}
                          data={allPoints} 
                          margin={{ top: 5, right: 5, left: 5, bottom: 25 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis 
                            dataKey="attemptNumber" 
                            type="number"
                            domain={[0, maxAttempts]}
                            label={{ value: 'Attempts', position: 'insideBottom', offset: -5, style: { textAnchor: 'middle', fill: '#64748b', fontSize: '9px' } }}
                            tick={{ fontSize: 9, fill: '#64748b' }}
                          />
                          <YAxis 
                            dataKey="mastery"
                            domain={[0, maxMastery]}
                            label={{ value: 'Mastery', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#64748b', fontSize: '9px' } }}
                            tick={{ fontSize: 9, fill: '#64748b' }}
                            tickFormatter={(value) => `${Math.round(value * 100)}%`}
                          />
                          <Tooltip content={<CustomTooltip />} />
                          <Line 
                            type="monotone" 
                            dataKey="mastery" 
                            stroke="#3b82f6" 
                            strokeWidth={2}
                            isAnimationActive={true}
                            animationDuration={300}
                            animationBegin={0}
                            dot={(props: any) => <ColoredDot {...props} isCurrent={props.payload.isCurrent} />}
                            activeDot={(props: any) => <ColoredDot {...props} isCurrent={props.payload.isCurrent} />}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    );
                  })()}
                </div>
              </div>
            </div>
            );
          })()}
          <div className="flex items-center gap-2">
            <button className="relative overflow-hidden rounded-md bg-slate-900 text-white px-4 py-2 text-sm hover:bg-slate-800 w-40 text-center" onClick={() => load()}>
              <span className="relative z-10 tabular-nums">Next</span>
              <span className="absolute inset-0 bg-white/20" style={{ width: `${100 - Math.round((remainingMs/autoNextMs)*100)}%` }} />
            </button>
            <label className="flex items-center gap-2 text-sm text-slate-600 select-none">
              <input type="checkbox" className="rounded border-slate-300" checked={autoAdvance} onChange={(e) => {
                const on = e.target.checked;
                setAutoAdvance(on);
                if (on && state === "checked") startAutoNext();
                if (!on) { if (timerId) clearTimeout(timerId); if (tickId) clearInterval(tickId); }
              }} />
              Auto-advance
            </label>
            <span className="text-xs text-slate-500">Enter to skip</span>
          </div>
          {/* Debug output moved to terminal via /api/debug */}
        </div>
      )}
      </MotionCard>
    </div>
  );
}
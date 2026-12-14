"use client";

import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, XCircle, Search, Plus, ChevronDown, ChevronUp, AlertTriangle, X } from "lucide-react";
import { PronunciationButton } from "@/components/PronunciationButton";
import { MotionCard } from "@/components/MotionPrimitives";
import { withBasePath } from "@/lib/basePath";
import { FolderPicks } from "@/components/FolderPicks";

// Audio player component for comprehension-audio tests
function AudioPlayer({ text, lang }: { text: string; lang: string }) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!text || lang !== "ar") {
      setError("Audio generation only available for Arabic");
      return;
    }

    setLoading(true);
    setError(null);
    let currentUrl: string | null = null;

    // Generate audio using the existing TTS service
    fetch(withBasePath("/api/pronounce"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, lang: "ar" }),
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error("Failed to generate audio");
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        currentUrl = url;
        setAudioUrl(url);
      })
      .catch((err) => {
        console.error("Error generating audio:", err);
        setError("Failed to generate audio");
      })
      .finally(() => {
        setLoading(false);
      });

    // Cleanup
    return () => {
      if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
      }
      // Also clean up any previous URL
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [text, lang]);

  if (loading) {
    return <div className="text-sm text-slate-500">Generating audio...</div>;
  }

  if (error) {
    return <div className="text-sm text-red-500">{error}</div>;
  }

  if (!audioUrl) {
    return null;
  }

  return <audio controls src={audioUrl} className="w-full" />;
}

// Clickable words component - makes words clickable and shows translations
function ClickableText({ 
  text, 
  wordTranslations, 
  onWordClick,
  isArabic = false
}: { 
  text: string; 
  wordTranslations?: Record<string, string>;
  onWordClick: (word: string, translation: string) => void;
  isArabic?: boolean;
}) {
  if (!wordTranslations || Object.keys(wordTranslations).length === 0) {
    return <span dir={isArabic ? "rtl" : undefined}>{text}</span>;
  }

  // Helper function to normalize Arabic text (same as backend)
  const normalizeArabic = (text: string): string => {
    let normalized = text.replace(/[\u064B-\u065F\u0670\u0640]/g, ''); // Remove diacritics and tatweel
    normalized = normalized.replace(/[،۔]/g, ''); // Remove Arabic punctuation
    return normalized.trim();
  };
  
  // Match phrases first (longest match), then individual words
  // This ensures "ناطحة سحاب" matches before just "ناطحة"
  const findMatches = (text: string): Array<{ start: number; end: number; text: string; translation: string; key: string }> => {
    const matches: Array<{ start: number; end: number; text: string; translation: string; key: string }> = [];
    
    // Get all dictionary keys sorted by length (longest first) for phrase matching
    const sortedKeys = Object.keys(wordTranslations)
      .filter(key => key.length > 0)
      .sort((a, b) => b.length - a.length); // Longest first
    
    // Track which character positions have been matched
    const matchedChars = new Set<number>();
    
    // First pass: Match phrases (multi-word entries) - longest first
    for (const key of sortedKeys) {
      if (key.includes(' ')) { // This is a phrase
        // Try exact match
        let index = text.indexOf(key);
        if (index === -1 && isArabic) {
          // Try normalized match
          const normalizedKey = normalizeArabic(key);
          const normalizedText = normalizeArabic(text);
          index = normalizedText.indexOf(normalizedKey);
          if (index !== -1) {
            // Find the actual position in original text (approximate)
            index = text.indexOf(key.split(' ')[0], index);
          }
        }
        
        if (index !== -1) {
          // Check if this range is already matched
          let alreadyMatched = false;
          for (let i = index; i < index + key.length && i < text.length; i++) {
            if (matchedChars.has(i)) {
              alreadyMatched = true;
              break;
            }
          }
          
          if (!alreadyMatched) {
            const translation = wordTranslations[key] || '';
            if (translation) {
              matches.push({
                start: index,
                end: index + key.length,
                text: key,
                translation,
                key: key
              });
              // Mark characters as matched
              for (let i = index; i < index + key.length && i < text.length; i++) {
                matchedChars.add(i);
              }
            }
          }
        }
      }
    }
    
    // Second pass: Match individual words (only if not already matched)
    const wordPattern = isArabic 
      ? /([\u0600-\u06FF]+)/g
      : /(\w+)/g;
    
    let match;
    const textCopy = text; // Create a copy for regex
    while ((match = wordPattern.exec(textCopy)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      const word = match[0];
      
      // Skip if already matched as part of a phrase
      let alreadyMatched = false;
      for (let i = start; i < end; i++) {
        if (matchedChars.has(i)) {
          alreadyMatched = true;
          break;
        }
      }
      
      if (alreadyMatched) continue;
      
      // Try to find translation
      const cleanWord = word.trim();
      const normalizedWord = cleanWord.replace(/[.,!?;:،۔]/g, '');
      const arabicNormalized = isArabic ? normalizeArabic(normalizedWord) : normalizedWord;
      
      let translation: string | null = null;
      let matchedKey: string | null = null;
      
      // Try exact match, normalized, then Arabic normalized
      if (wordTranslations[cleanWord]) {
        translation = wordTranslations[cleanWord];
        matchedKey = cleanWord;
      } else if (wordTranslations[normalizedWord]) {
        translation = wordTranslations[normalizedWord];
        matchedKey = normalizedWord;
      } else if (isArabic && wordTranslations[arabicNormalized]) {
        translation = wordTranslations[arabicNormalized];
        matchedKey = arabicNormalized;
      } else if (isArabic) {
        // Try finding by normalized key
        const foundKey = Object.keys(wordTranslations).find(
          k => normalizeArabic(k) === arabicNormalized
        );
        if (foundKey) {
          translation = wordTranslations[foundKey];
          matchedKey = foundKey;
        }
      }
      
      if (translation) {
        matches.push({
          start,
          end,
          text: word,
          translation,
          key: matchedKey || word
        });
        // Mark as matched
        for (let i = start; i < end; i++) {
          matchedChars.add(i);
        }
      }
    }
    
    // Sort matches by start position
    return matches.sort((a, b) => a.start - b.start);
  };
  
  const matches = findMatches(text);
  
  // Build the output by interleaving matches with non-matched text
  const parts: Array<{ text: string; isClickable: boolean; translation?: string; key?: string }> = [];
  let lastIndex = 0;
  
  matches.forEach(match => {
    // Add text before match
    if (match.start > lastIndex) {
      parts.push({ text: text.substring(lastIndex, match.start), isClickable: false });
    }
    // Add match
    parts.push({
      text: match.text,
      isClickable: true,
      translation: match.translation,
      key: match.key
    });
    lastIndex = match.end;
  });
  
  // Add remaining text
  if (lastIndex < text.length) {
    parts.push({ text: text.substring(lastIndex), isClickable: false });
  }
  
  return (
    <span dir={isArabic ? "rtl" : undefined}>
      {parts.map((part, idx) => {
        if (!part.isClickable) {
          return <span key={idx}>{part.text}</span>;
        }
        
        return (
          <span
            key={idx}
            onClick={(e) => {
              e.stopPropagation();
              onWordClick(part.key || part.text, part.translation!);
            }}
            className="cursor-pointer text-blue-600 underline decoration-blue-400 hover:bg-blue-50 hover:text-blue-700 transition-colors rounded px-0.5"
            title="Click to see translation (-0.25 points)"
          >
            {part.text}
          </span>
        );
      })}
    </span>
  );
}

type TestType = "complete-sentence" | "comprehension-written" | "comprehension-audio" | "dialogue";

export default function Test() {
  const [testType, setTestType] = useState<TestType>("complete-sentence");
  const [mode, setMode] = useState<"easy" | "normal">("normal"); // For complete-sentence
  const [comprehensionMode, setComprehensionMode] = useState<"mcq" | "written">("written"); // For comprehension
  const [questionCount, setQuestionCount] = useState<5 | 10 | 20>(10);
  const [decks, setDecks] = useState<{ id: string; name: string; lang: string; cardCount: number; folderPath?: string | null }[]>([]);
  const [selectedDeckIds, setSelectedDeckIds] = useState<string[]>([]);
  const [selectedAllSets, setSelectedAllSets] = useState<boolean>(true);
  const [deckSearch, setDeckSearch] = useState<string>("");
  const [showDeckDropdown, setShowDeckDropdown] = useState<boolean>(false);
  const [showSearchBar, setShowSearchBar] = useState<boolean>(false);
  
  // Test state
  const [testInProgress, setTestInProgress] = useState<boolean>(false);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);
  const [testResults, setTestResults] = useState<Array<{ question: any; isCorrect: boolean | null }>>([]);
  const [currentQuestion, setCurrentQuestion] = useState<any>(null);
  const [userAnswer, setUserAnswer] = useState<string>("");
  const [selectedOption, setSelectedOption] = useState<string>("");
  const [isChecked, setIsChecked] = useState<boolean>(false);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [showSettingsCollapsed, setShowSettingsCollapsed] = useState<boolean>(false);
  const [showWarningModal, setShowWarningModal] = useState<boolean>(false);
  const [pendingSettingChange, setPendingSettingChange] = useState<(() => void) | null>(null);
  const [wordClickCount, setWordClickCount] = useState<number>(0); // Track clicks for penalty
  const [showTranslationModal, setShowTranslationModal] = useState<{ word: string; translation: string } | null>(null);
  const [usedWords, setUsedWords] = useState<string[]>([]); // Track words already tested to avoid duplicates
  const [gradingFeedback, setGradingFeedback] = useState<string | null>(null); // AI grading feedback for dialogue tests
  const [isGrading, setIsGrading] = useState<boolean>(false); // Loading state for AI grading
  
  const searchParams = useSearchParams();
  const selectedLang = searchParams.get("lang") || undefined;
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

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
      console.log("[test] Loaded decks with counts:", filteredDecks);
      setDecks(filteredDecks);
    })();
  }, [selectedLang]);

  // Auto-focus input when question loads
  useEffect(() => {
    if (currentQuestion && !isChecked && inputRef.current && testType !== "comprehension-audio") {
      inputRef.current.focus();
    }
  }, [currentQuestion, isChecked, testType]);

  async function generateQuestion() {
    if (!selectedLang) {
      alert("Please select a language first");
      return;
    }

    setLoading(true);
    setIsChecked(false);
    setIsCorrect(null);
    setUserAnswer("");
    setSelectedOption("");
    setWordClickCount(0); // Reset click count for new question

    try {
      const params = new URLSearchParams();
      params.set("testType", testType);
      params.set("lang", selectedLang);
      if (!selectedAllSets && selectedDeckIds.length > 0) {
        params.set("deckIds", selectedDeckIds.join(","));
      }
      if (testType === "complete-sentence") {
        params.set("mode", mode);
      } else if (testType === "comprehension-written" || testType === "comprehension-audio") {
        params.set("mode", comprehensionMode);
      }
      // Pass used words to avoid duplicates
      if (usedWords.length > 0) {
        params.set("usedWords", usedWords.join(","));
      }

      const r = await fetch(withBasePath(`/api/test/generate?${params.toString()}`));
      if (!r.ok) {
        const error = await r.json();
        throw new Error(error.error || "Failed to generate test question");
      }

      const question = await r.json();
      setCurrentQuestion(question);
      
      // Track the correct answer word to avoid duplicates in next questions
      // For complete-sentence, track the missing word
      // For comprehension, track key words from the passage/context
      // For dialogue, track key words from the context/prompt
      if (question.correctAnswer) {
        setUsedWords(prev => {
          const newUsed = [...prev, question.correctAnswer];
          // Keep only last 10 to avoid prompt getting too long
          return newUsed.slice(-10);
        });
      } else if (testType === "dialogue" && question.exampleResponse) {
        // For dialogue, track words from example response
        const exampleWords = question.exampleResponse.split(/\s+/).filter((w: string) => w.trim().length > 1);
        setUsedWords(prev => {
          const newUsed = [...prev, ...exampleWords.slice(0, 3)]; // Track first 3 words
          return newUsed.slice(-10);
        });
      }
      
      // For comprehension tests, also extract key words from passage to avoid
      if ((testType === "comprehension-written" || testType === "comprehension-audio") && question.passage) {
        // Extract words from passage that are in our vocabulary
        const passageWords = question.passage.split(/\s+/).filter((w: string) => w.trim().length > 0);
        const vocabWords = Object.keys(question.metadata?.wordTranslations || {});
        const foundWords = passageWords.filter((w: string) => vocabWords.includes(w.trim())).slice(0, 3); // Top 3 words
        if (foundWords.length > 0) {
          setUsedWords(prev => {
            const newUsed = [...prev, ...foundWords];
            return newUsed.slice(-10);
          });
        }
      }
    } catch (err: any) {
      alert(err.message || "Failed to generate question");
    } finally {
      setLoading(false);
    }
  }

  function handleWordClick(word: string, translation: string) {
    if (isChecked) return; // Don't allow clicks after answer is checked
    
    setWordClickCount(prev => prev + 1);
    setShowTranslationModal({ word, translation });
  }

  async function checkAnswer() {
    if (!currentQuestion) return;

    let correct = false;
    let feedback: string | null = null;

    // Check if this is an MCQ question (either complete-sentence easy mode or comprehension MCQ mode)
    const isMCQ = (testType === "complete-sentence" && mode === "easy") || 
                  ((testType === "comprehension-written" || testType === "comprehension-audio") && comprehensionMode === "mcq");
    
    if (testType === "dialogue") {
      // For dialogue tests, use AI grading
      setIsGrading(true);
      setGradingFeedback(null);
      
      try {
        const response = await fetch(withBasePath("/api/test/grade-dialogue"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            context: currentQuestion.context,
            prompt: currentQuestion.prompt,
            userResponse: userAnswer.trim(),
            lang: selectedLang || "",
            vocabulary: currentQuestion.metadata?.vocabulary || [],
          }),
        });

        if (!response.ok) {
          throw new Error("Failed to grade dialogue response");
        }

        const result = await response.json();
        correct = result.isCorrect === true;
        feedback = result.feedback || null;
      } catch (err: any) {
        console.error("Error grading dialogue:", err);
        // Fallback: treat as incorrect if grading fails
        correct = false;
        feedback = "Unable to grade response. Please try again.";
      } finally {
        setIsGrading(false);
      }
    } else if (isMCQ) {
      // For MCQ, compare selected option directly (case-sensitive for Hindi/Arabic)
      correct = selectedOption === currentQuestion.correctAnswer;
    } else {
      // For written answers, normalize and compare
      const userNorm = userAnswer.trim().toLowerCase();
      const correctNorm = currentQuestion.correctAnswer.trim().toLowerCase();
      correct = userNorm === correctNorm;
    }

    // Apply penalty: deduct 0.25 points per word click
    // If clicks reduce score below 0, mark as incorrect
    const penalty = wordClickCount * 0.25;
    const finalCorrect = correct && penalty < 1.0; // If penalty >= 1.0, always incorrect

    setIsCorrect(finalCorrect);
    setGradingFeedback(feedback);
    setIsChecked(true);

    // Save to test history with click count (don't await - let it run in background)
    saveTestResult(finalCorrect).catch(err => {
      console.error("[test] Failed to save test result:", err);
    });
    
    // Update test results
    setTestResults(prev => [...prev, { question: currentQuestion, isCorrect: finalCorrect }]);
  }

  async function saveTestResult(correct: boolean) {
    if (!currentQuestion) {
      console.warn("[test] Cannot save: no current question");
      return;
    }

    if (!selectedLang) {
      console.error("[test] Cannot save: selectedLang is missing");
      return;
    }

    try {
      // Determine if this is an MCQ question
      const isMCQ = (testType === "complete-sentence" && mode === "easy") || 
                    ((testType === "comprehension-written" || testType === "comprehension-audio") && comprehensionMode === "mcq");
      
      const questionText = currentQuestion.question || currentQuestion.sentence || currentQuestion.prompt;
      const correctAnswerText = testType === "dialogue" 
        ? (currentQuestion.exampleResponse || currentQuestion.correctAnswer || "N/A (AI graded)")
        : currentQuestion.correctAnswer;

      if (!questionText || !correctAnswerText) {
        console.error("[test] Cannot save: missing question or correctAnswer", { questionText, correctAnswerText });
        return;
      }

      const requestBody = {
        testType,
        lang: selectedLang,
        deckIds: selectedAllSets ? [] : selectedDeckIds,
        question: questionText,
        correctAnswer: correctAnswerText,
        userAnswer: isMCQ ? selectedOption : userAnswer,
        isCorrect: correct,
        mode: testType === "complete-sentence" ? mode : (testType.includes("comprehension") ? comprehensionMode : null),
        metadata: JSON.stringify({
          ...(currentQuestion.metadata || {}),
          wordClickCount, // Include click count in metadata
          penalty: wordClickCount * 0.25,
          gradingFeedback: gradingFeedback, // Include AI grading feedback for dialogue tests
        }),
      };

      console.log("[test] Saving test result:", { testType, lang: selectedLang, isCorrect: correct, questionLength: questionText.length });

      const response = await fetch(withBasePath("/api/test/history"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        console.error("[test] Failed to save test result:", response.status, errorData);
        throw new Error(`API returned ${response.status}: ${JSON.stringify(errorData)}`);
      } else {
        const savedData = await response.json().catch(() => null);
        console.log("[test] Successfully saved test result:", savedData?.id || "unknown");
      }
    } catch (err: any) {
      console.error("[test] Failed to save test result:", err?.message || err);
    }
  }

  function handleSettingChange(changeFn: () => void) {
    if (testInProgress) {
      setPendingSettingChange(() => changeFn);
      setShowWarningModal(true);
    } else {
      changeFn();
    }
  }

  function confirmSettingChange() {
    if (pendingSettingChange) {
      // Reset test state
      setTestInProgress(false);
      setCurrentQuestionIndex(0);
      setTestResults([]);
      setCurrentQuestion(null);
      setUserAnswer("");
      setSelectedOption("");
      setIsChecked(false);
      setIsCorrect(null);
      
      // Apply the pending change
      pendingSettingChange();
      setPendingSettingChange(null);
      setShowWarningModal(false);
    }
  }

  function cancelSettingChange() {
    setPendingSettingChange(null);
    setShowWarningModal(false);
  }

  async function startTest() {
    if (!selectedLang) {
      alert("Please select a language first");
      return;
    }

    setTestInProgress(true);
    setCurrentQuestionIndex(0);
    setTestResults([]);
    setShowSettingsCollapsed(true);
    setUsedWords([]); // Reset used words for new test
    await generateQuestion();
  }

  function nextQuestion() {
    // Check if we've completed all questions
    // currentQuestionIndex is 0-based, so after answering question 0, we're moving to question 1
    // If questionCount is 10, we need questions 0-9, so when currentQuestionIndex is 9 and we click next, we're done
    const nextIndex = currentQuestionIndex + 1;
    if (nextIndex >= questionCount) {
      // Test complete - testResults already includes current result from checkAnswer
      const correctCount = testResults.filter(r => r.isCorrect === true).length;
      
      setTestInProgress(false);
      setCurrentQuestion(null);
      setShowSettingsCollapsed(false);
      setCurrentQuestionIndex(0);
      setTestResults([]);
      // Show results summary
      alert(`Test complete! You got ${correctCount} out of ${questionCount} questions correct.`);
      return;
    }

    // Move to next question
    setCurrentQuestionIndex(nextIndex);
    setIsChecked(false);
    setIsCorrect(null);
    setUserAnswer("");
    setSelectedOption("");
    setWordClickCount(0); // Reset click count for new question
    setGradingFeedback(null); // Reset AI grading feedback
    generateQuestion();
  }

  if (!selectedLang) {
    return (
      <MotionCard className="rounded-2xl bg-white/90 p-6 shadow-sm ring-1 ring-slate-100">
        <div className="text-lg font-medium">Please select a language to start testing</div>
      </MotionCard>
    );
  }

  return (
    <div className="grid gap-4">
      {/* Test settings card */}
      <MotionCard className="rounded-2xl bg-white/90 p-4 ring-1 ring-slate-100 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="text-sm font-medium text-slate-700">Test settings</div>
          {testInProgress && (
            <button
              onClick={() => setShowSettingsCollapsed(!showSettingsCollapsed)}
              className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1"
            >
              {showSettingsCollapsed ? (
                <>
                  <ChevronDown className="w-3 h-3" />
                  Show
                </>
              ) : (
                <>
                  <ChevronUp className="w-3 h-3" />
                  Hide
                </>
              )}
            </button>
          )}
        </div>

        {(testInProgress && showSettingsCollapsed) ? (
          <div className="grid gap-2">
            {/* Progress bar */}
            <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
              <div
                className="bg-slate-900 h-full transition-all duration-300"
                style={{ width: `${((currentQuestionIndex + 1) / questionCount) * 100}%` }}
              />
            </div>
            {/* Settings summary */}
            <div className="text-xs text-slate-500 space-y-1">
              <div>
                <span className="font-medium text-slate-600">Type:</span>{" "}
                {testType === "complete-sentence" && "Complete sentence"}
                {testType === "comprehension-written" && "Comprehension (written)"}
                {testType === "comprehension-audio" && "Comprehension (audio)"}
                {testType === "dialogue" && "Dialogue"}
                {" • "}
                <span className="font-medium text-slate-600">Mode:</span>{" "}
                {testType === "complete-sentence" && (mode === "easy" ? "Easy" : "Normal")}
                {(testType === "comprehension-written" || testType === "comprehension-audio") && 
                  (comprehensionMode === "mcq" ? "MCQ" : "Written")}
                {testType === "dialogue" && "N/A"}
              </div>
              <div>
                <span className="font-medium text-slate-600">Scope:</span>{" "}
                {selectedAllSets 
                  ? "All my Sets" 
                  : selectedDeckIds.length > 0 
                    ? `${selectedDeckIds.length} deck${selectedDeckIds.length > 1 ? "s" : ""} selected`
                    : "No decks selected"}
                {" • "}
                <span className="font-medium text-slate-600">Questions:</span> {questionCount}
              </div>
              <div className="text-slate-400">
                Question {currentQuestionIndex + 1} of {questionCount}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            {/* Type */}
            <div className="grid gap-2">
              <label className="text-xs font-medium text-slate-700">Type</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  onClick={() => handleSettingChange(() => setTestType("complete-sentence"))}
                  className={`px-3 py-2 text-xs rounded-md transition-colors ${
                    testType === "complete-sentence"
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Complete sentence
                </button>
                <button
                  onClick={() => handleSettingChange(() => setTestType("comprehension-written"))}
                  className={`px-3 py-2 text-xs rounded-md transition-colors ${
                    testType === "comprehension-written"
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Comprehension (written)
                </button>
                <button
                  onClick={() => handleSettingChange(() => setTestType("comprehension-audio"))}
                  className={`px-3 py-2 text-xs rounded-md transition-colors ${
                    testType === "comprehension-audio"
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Comprehension (audio)
                </button>
                <button
                  onClick={() => handleSettingChange(() => setTestType("dialogue"))}
                  className={`px-3 py-2 text-xs rounded-md transition-colors ${
                    testType === "dialogue"
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Dialogue
                </button>
              </div>
            </div>

            {/* Mode selection based on test type */}
            {testType === "complete-sentence" && (
              <div className="grid gap-2">
                <label className="text-xs font-medium text-slate-700">Mode</label>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleSettingChange(() => setMode("easy"))}
                    className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
                      mode === "easy"
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Easy (dropdown)
                  </button>
                  <button
                    onClick={() => handleSettingChange(() => setMode("normal"))}
                    className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
                      mode === "normal"
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Normal (type)
                  </button>
                </div>
              </div>
            )}

            {(testType === "comprehension-written" || testType === "comprehension-audio") && (
              <div className="grid gap-2">
                <label className="text-xs font-medium text-slate-700">Mode</label>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleSettingChange(() => setComprehensionMode("mcq"))}
                    className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
                      comprehensionMode === "mcq"
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    MCQ
                  </button>
                  <button
                    onClick={() => handleSettingChange(() => setComprehensionMode("written"))}
                    className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
                      comprehensionMode === "written"
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Written
                  </button>
                </div>
              </div>
            )}

            {/* Scope */}
            <div className="grid gap-2">
              <label className="text-xs font-medium text-slate-700">Scope</label>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  {selectedAllSets ? (
                    <>
                      <span className="inline-flex items-center gap-2 rounded-full bg-slate-900 text-white px-3 py-1.5 text-sm font-medium">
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
                                handleSettingChange(() => {
                                  const newDeckIds = selectedDeckIds.filter(x => x !== id);
                                  setSelectedDeckIds(newDeckIds);
                                  if (newDeckIds.length === 0) {
                                    setSelectedAllSets(true);
                                  }
                                });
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
              </div>

              {/* Search bar */}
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
                        if (!deckSearch) {
                          setTimeout(() => {
                            setShowSearchBar(false);
                            setShowDeckDropdown(false);
                          }, 200);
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
                          handleSettingChange(() => {
                            setSelectedAllSets(true);
                            setSelectedDeckIds([]);
                            setShowDeckDropdown(false);
                            setDeckSearch("");
                            setShowSearchBar(false);
                          });
                        }}
                      >
                        All my Sets
                      </button>
                      <FolderPicks
                decks={decks}
                onPick={(ids) => {
                  handleSettingChange(() => {
                    setSelectedAllSets(false);
                    setSelectedDeckIds(ids);
                    setShowDeckDropdown(false);
                    setDeckSearch("");
                    setShowSearchBar(false);
                  });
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
                                    handleSettingChange(() => {
                                      setSelectedAllSets(false);
                                      setSelectedDeckIds(prev => prev.includes(d.id) ? prev : [...prev, d.id]);
                                      setShowDeckDropdown(false);
                                      setDeckSearch("");
                                      setShowSearchBar(false);
                                    });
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
            </div>

            {/* # Questions */}
            <div className="grid gap-2">
              <label className="text-xs font-medium text-slate-700"># Questions</label>
              <div className="flex gap-2">
                {([5, 10, 20] as const).map((count) => (
                  <button
                    key={count}
                    onClick={() => handleSettingChange(() => setQuestionCount(count))}
                    className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
                      questionCount === count
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>

            {/* Start Button */}
            <div className="pt-2">
              <button
                onClick={startTest}
                disabled={loading || !selectedLang}
                className="w-full rounded-md bg-slate-900 text-white px-4 py-2.5 text-sm font-medium hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? "Starting..." : "Start Test"}
              </button>
            </div>
          </div>
        )}
      </MotionCard>

      {/* Warning Modal */}
      {showWarningModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 max-w-md mx-4 shadow-xl">
            <div className="flex items-start gap-3 mb-4">
              <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="text-lg font-semibold text-slate-900 mb-1">Change Settings?</h3>
                <p className="text-sm text-slate-600">
                  Changing settings will end your current test and all progress will be lost. Are you sure you want to continue?
                </p>
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                onClick={cancelSettingChange}
                className="px-4 py-2 text-sm rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmSettingChange}
                className="px-4 py-2 text-sm rounded-md bg-slate-900 text-white hover:bg-slate-800"
              >
                Yes, Start New Test
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main test card */}
      <MotionCard className="rounded-2xl bg-white/90 p-6 shadow-sm ring-1 ring-slate-100 grid gap-5">
        {!testInProgress && !currentQuestion && !loading && (
          <div className="text-center py-8 text-slate-500 text-sm">
            Configure your test settings above and click "Start Test" to begin.
          </div>
        )}

        {/* Progress bar in main card (only when test is in progress and settings are expanded) */}
        {testInProgress && !showSettingsCollapsed && (
          <div className="grid gap-2 mb-2">
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>Question {currentQuestionIndex + 1} of {questionCount}</span>
              <span className="text-xs text-slate-400">
                {Math.round(((currentQuestionIndex + 1) / questionCount) * 100)}%
              </span>
            </div>
            <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
              <div
                className="bg-slate-900 h-full transition-all duration-300"
                style={{ width: `${((currentQuestionIndex + 1) / questionCount) * 100}%` }}
              />
            </div>
          </div>
        )}

        {loading && (
          <div className="text-center py-8 text-slate-500">
            Generating question...
          </div>
        )}

        {currentQuestion && !loading && (
          <>
            {/* Question display - varies by test type */}
            {testType === "complete-sentence" && (
              <div className="grid gap-4">
                <div className="text-lg font-medium text-slate-700" dir={selectedLang === "ar" ? "rtl" : undefined}>
                  <ClickableText
                    text={currentQuestion.sentence}
                    wordTranslations={currentQuestion.metadata?.wordTranslations}
                    onWordClick={handleWordClick}
                    isArabic={selectedLang === "ar"}
                  />
                </div>
                {mode === "easy" ? (
                  <div className="grid gap-2">
                    <label className="text-sm text-slate-600">Select the correct answer:</label>
                    <select
                      value={selectedOption}
                      onChange={(e) => {
                        setSelectedOption(e.target.value);
                      }}
                      className="rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400"
                      disabled={isChecked}
                    >
                      <option value="">-- Select --</option>
                      {currentQuestion.options?.map((opt: string, idx: number) => (
                        <option key={idx} value={opt}>{opt}</option>
                      ))}
                    </select>
                    {(!currentQuestion.options || currentQuestion.options.length === 0) && (
                      <div className="text-xs text-red-500">No options available</div>
                    )}
                  </div>
                ) : (
                  <div className="grid gap-2">
                    <label className="text-sm text-slate-600">Fill in the blank:</label>
                    <input
                      ref={inputRef as any}
                      type="text"
                      value={userAnswer}
                      onChange={(e) => setUserAnswer(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !isChecked && userAnswer.trim()) {
                          checkAnswer();
                        }
                      }}
                      className="rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400"
                      placeholder="Type your answer"
                      disabled={isChecked}
                      dir={selectedLang === "ar" ? "rtl" : undefined}
                    />
                  </div>
                )}
              </div>
            )}

            {(testType === "comprehension-written" || testType === "comprehension-audio") && (
              <div className="grid gap-4">
                {testType === "comprehension-audio" && currentQuestion.passage && (
                  <div className="flex items-center justify-center">
                    <AudioPlayer text={currentQuestion.passage} lang={selectedLang || ""} />
                  </div>
                )}
                <div className="text-base text-slate-700 whitespace-pre-wrap" dir={selectedLang === "ar" ? "rtl" : undefined}>
                  <ClickableText
                    text={currentQuestion.passage}
                    wordTranslations={currentQuestion.metadata?.wordTranslations}
                    onWordClick={handleWordClick}
                    isArabic={selectedLang === "ar"}
                  />
                </div>
                <div className="text-lg font-medium text-slate-900" dir={selectedLang === "ar" ? "rtl" : undefined}>
                  <ClickableText
                    text={currentQuestion.question}
                    wordTranslations={currentQuestion.metadata?.wordTranslations}
                    onWordClick={handleWordClick}
                    isArabic={selectedLang === "ar"}
                  />
                </div>
                {comprehensionMode === "mcq" ? (
                  <div className="grid gap-2">
                    {currentQuestion.options?.map((opt: string, idx: number) => (
                      <button
                        key={idx}
                        onClick={() => !isChecked && setSelectedOption(opt)}
                        className={`px-4 py-2 text-left rounded-md border transition-colors ${
                          selectedOption === opt
                            ? "border-slate-900 bg-slate-50"
                            : "border-slate-300 hover:bg-slate-50"
                        } ${isChecked ? "opacity-60" : ""}`}
                        disabled={isChecked}
                      >
                        {String.fromCharCode(65 + idx)}. {opt}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid gap-2">
                    <label className="text-sm text-slate-600">Your answer:</label>
                    <textarea
                      ref={inputRef as any}
                      value={userAnswer}
                      onChange={(e) => setUserAnswer(e.target.value)}
                      className="rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400 min-h-[100px]"
                      placeholder="Type your answer"
                      disabled={isChecked}
                      dir={selectedLang === "ar" ? "rtl" : undefined}
                    />
                  </div>
                )}
              </div>
            )}

            {testType === "dialogue" && (
              <div className="grid gap-4">
                <div className="bg-slate-50 p-4 rounded-md">
                  <div className="text-sm text-slate-600 mb-2">Context:</div>
                  <div className="text-base text-slate-700 whitespace-pre-wrap" dir={selectedLang === "ar" ? "rtl" : undefined}>
                    <ClickableText
                      text={currentQuestion.context}
                      wordTranslations={currentQuestion.metadata?.wordTranslations}
                      onWordClick={handleWordClick}
                      isArabic={selectedLang === "ar"}
                    />
                  </div>
                </div>
                <div className="text-lg font-medium text-slate-900" dir={selectedLang === "ar" ? "rtl" : undefined}>
                  <ClickableText
                    text={currentQuestion.prompt}
                    wordTranslations={currentQuestion.metadata?.wordTranslations}
                    onWordClick={handleWordClick}
                    isArabic={selectedLang === "ar"}
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm text-slate-600">Your response:</label>
                  <textarea
                    ref={inputRef as any}
                    value={userAnswer}
                    onChange={(e) => setUserAnswer(e.target.value)}
                    className="rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400 min-h-[100px]"
                    placeholder="Type your response"
                    disabled={isChecked}
                    dir={selectedLang === "ar" ? "rtl" : undefined}
                  />
                </div>
              </div>
            )}

            {/* Word click penalty indicator */}
            {wordClickCount > 0 && !isChecked && (
              <div className="text-xs text-amber-600 bg-amber-50 px-3 py-2 rounded-md border border-amber-200">
                ⚠️ You've clicked {wordClickCount} word{wordClickCount > 1 ? "s" : ""} (-{wordClickCount * 0.25} points)
              </div>
            )}

            {/* Translation Modal */}
            {showTranslationModal && (
              <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowTranslationModal(null)}>
                <div className="bg-white rounded-xl p-6 max-w-md mx-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="text-lg font-semibold text-slate-900 mb-2">Translation</h3>
                      <div className="text-sm text-slate-600 mb-1">Word:</div>
                      <div className="text-base font-medium text-slate-900 mb-4">{showTranslationModal.word}</div>
                      <div className="text-sm text-slate-600 mb-1">Translation:</div>
                      <div className="text-base text-slate-700">{showTranslationModal.translation}</div>
                    </div>
                    <button
                      onClick={() => setShowTranslationModal(null)}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="text-xs text-amber-600 bg-amber-50 px-3 py-2 rounded-md border border-amber-200">
                    ⚠️ Each word click reduces your score by 0.25 points
                  </div>
                </div>
              </div>
            )}

            {/* Answer feedback */}
            {isChecked && (
              <div className="grid gap-3 p-4 rounded-md bg-slate-50 border border-slate-200">
                {isGrading ? (
                  <div className="flex items-center gap-2 text-sm text-slate-600">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-slate-900"></div>
                    <span>Grading your response...</span>
                  </div>
                ) : (
                  <>
                    <div className={`flex items-center gap-2 text-sm font-medium ${
                      isCorrect ? "text-green-700" : "text-red-700"
                    }`}>
                      {isCorrect ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
                      <span>
                        {isCorrect ? "Correct!" : "Incorrect"}
                        {wordClickCount > 0 && (
                          <span className="text-xs text-amber-600 ml-2">
                            ({wordClickCount} click{wordClickCount > 1 ? "s" : ""} = -{wordClickCount * 0.25} points)
                          </span>
                        )}
                      </span>
                    </div>
                    {testType === "dialogue" ? (
                      // For dialogue tests, show AI feedback and example response
                      <div className="grid gap-2">
                        {gradingFeedback && (
                          <div>
                            <div className="text-xs text-slate-600 mb-1">Feedback:</div>
                            <div className="text-sm text-slate-700">{gradingFeedback}</div>
                          </div>
                        )}
                        {currentQuestion.exampleResponse && (
                          <div>
                            <div className="text-xs text-slate-600 mb-1">Example response:</div>
                            <div className="text-sm text-slate-700 italic" dir={selectedLang === "ar" ? "rtl" : undefined}>
                              {currentQuestion.exampleResponse}
                            </div>
                            <div className="text-xs text-slate-500 mt-1">
                              (Note: There can be multiple valid responses)
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      // For other test types, show correct answer and translation
                      <>
                        {!isCorrect && (
                          <div className="grid gap-2">
                            <div>
                              <div className="text-xs text-slate-600 mb-1">Correct answer:</div>
                              <div className="text-sm font-medium text-slate-900">{currentQuestion.correctAnswer}</div>
                            </div>
                            {currentQuestion.translation && (
                              <div>
                                <div className="text-xs text-slate-600 mb-1">
                                  {testType === "complete-sentence" ? "Translation:" : "Passage translation:"}
                                </div>
                                <div className="text-sm text-slate-700" dangerouslySetInnerHTML={{
                                  __html: currentQuestion.translation
                                    .replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold text-slate-900">$1</strong>')
                                }} />
                              </div>
                            )}
                          </div>
                        )}
                        {isCorrect && currentQuestion.translation && (
                          <div>
                            <div className="text-xs text-slate-600 mb-1">
                              {testType === "complete-sentence" ? "Translation:" : "Passage translation:"}
                            </div>
                            <div className="text-sm text-slate-700" dangerouslySetInnerHTML={{
                              __html: currentQuestion.translation
                                .replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold text-slate-900">$1</strong>')
                            }} />
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Action buttons */}
            <div className="flex gap-2">
              {!isChecked ? (
                <button
                  onClick={checkAnswer}
                  disabled={
                    isGrading ||
                    (testType === "complete-sentence" 
                      ? (mode === "easy" ? !selectedOption : !userAnswer.trim())
                      : (testType === "comprehension-written" || testType === "comprehension-audio")
                      ? (comprehensionMode === "mcq" ? !selectedOption : !userAnswer.trim())
                      : testType === "dialogue"
                      ? !userAnswer.trim()
                      : true)
                  }
                  className="rounded-md bg-slate-900 text-white px-4 py-2 text-sm hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  {isGrading ? (
                    <>
                      <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-white"></div>
                      <span>Grading...</span>
                    </>
                  ) : (
                    "Check"
                  )}
                </button>
              ) : (
                <button
                  onClick={nextQuestion}
                  className="rounded-md bg-slate-900 text-white px-4 py-2 text-sm hover:bg-slate-800"
                >
                  Next Question
                </button>
              )}
            </div>
          </>
        )}
      </MotionCard>
    </div>
  );
}


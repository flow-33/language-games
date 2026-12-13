import { prisma } from "@/lib/db";
import { getCurrentUser, checkAndIncrementQuota, isAiAllowedForUser } from "@/lib/auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type TestType = "complete-sentence" | "comprehension-written" | "comprehension-audio" | "dialogue";

// Generate test question using AI
async function generateTestQuestion(
  userId: string,
  testType: TestType,
  lang: string,
  deckIds: string[],
  mode: "easy" | "normal" | "mcq" | "written",
  usedWords: string[] = [] // Track words already tested to avoid duplicates
) {
  // Fetch vocabulary from selected decks owned by user
  const where: any = { userId, lang, suspended: false };
  if (deckIds.length > 0) {
    where.deckId = { in: deckIds };
  }

  // Fetch cards for GPT prompt (limited to 50 for context)
  const cardsForPrompt = await prisma.card.findMany({
    where,
    select: { front: true, back: true },
    take: 50, // Limit for context
  });

  if (cardsForPrompt.length === 0) {
    throw new Error("No cards available in selected decks");
  }

  // Fetch ALL cards from selected decks to build comprehensive dictionary
  // This ensures we have translations for all words GPT might use
  const allCards = await prisma.card.findMany({
    where,
    select: { front: true, back: true },
    // No limit - get all cards for comprehensive dictionary
  });

  // Prepare vocabulary list for AI (use limited set for prompt)
  const vocabulary = cardsForPrompt.map(c => `${c.front} = ${c.back}`).join(", ");

  // Build comprehensive word-to-translation dictionary from ALL cards
  // This will be included in metadata so no additional API calls are needed
  const wordTranslations: Record<string, string> = {};

  // Helper function to normalize Arabic text for matching
  const normalizeArabic = (text: string): string => {
    // Remove diacritics
    let normalized = text.replace(/[\u064B-\u065F\u0670\u0640]/g, '');
    // Remove common Arabic punctuation
    normalized = normalized.replace(/[،۔]/g, '');
    // Trim whitespace
    return normalized.trim();
  };

  // First pass: Add all exact phrase matches (front/back pairs)
  allCards.forEach(card => {
    const front = card.front.trim();
    const back = card.back.trim();

    // Add exact phrase matches
    wordTranslations[front] = back;
    wordTranslations[back] = front;

    // Add normalized versions for Arabic
    if (lang === "ar") {
      const frontNormalized = normalizeArabic(front);
      const backNormalized = normalizeArabic(back);

      if (frontNormalized !== front) {
        wordTranslations[frontNormalized] = back;
      }
      if (backNormalized !== back) {
        wordTranslations[backNormalized] = back;
      }
    }
  });

  // Second pass: Only add individual words if they appear as standalone cards
  // This prevents wrong translations from phrase components
  const standaloneWords = new Set<string>();
  allCards.forEach(card => {
    const front = card.front.trim();
    const back = card.back.trim();

    // If the card is a single word (no spaces), it's a standalone word
    if (!front.includes(' ') && !back.includes(' ')) {
      standaloneWords.add(front);
      standaloneWords.add(back);

      // Add normalized versions
      if (lang === "ar") {
        const frontNormalized = normalizeArabic(front);
        const backNormalized = normalizeArabic(back);
        standaloneWords.add(frontNormalized);
        standaloneWords.add(backNormalized);
      }
    }
  });

  // Third pass: Add individual word translations ONLY for standalone words
  allCards.forEach(card => {
    const front = card.front.trim();
    const back = card.back.trim();

    // Only add individual words if they're standalone (not part of phrases)
    if (standaloneWords.has(front)) {
      // This word appears as a standalone card, so it's safe to add
      wordTranslations[front] = back;
      wordTranslations[back] = front;
    }
    if (standaloneWords.has(back)) {
      wordTranslations[back] = front;
      wordTranslations[front] = back;
    }
  });

  console.log(`[test/generate] Built dictionary with ${Object.keys(wordTranslations).length} entries from ${allCards.length} cards`);


  // Use Gemini API to generate test content
  const geminiApiKey = process.env.GEMINI_API_KEY;
  if (!geminiApiKey) {
    throw new Error("Gemini API key not configured");
  }

  let prompt = "";
  let systemPrompt = "";

  if (testType === "complete-sentence") {
    // Language-specific instructions
    const langSpecificInstructions = lang === "ar"
      ? "NEVER use Modern Standard Arabic (MSA/Fusha). Use colloquial Egyptian Arabic with proper grammar."
      : lang === "hi"
        ? "Use natural Hindi (Devanagari script) with proper grammar. Ensure sentences are COMPLETE and grammatically correct. Hindi sentences may require auxiliary verbs, particles, or postpositions - you may use common Hindi function words (like 'है', 'हैं', 'रही है', 'को', 'से', 'में') even if not in the vocabulary list, as these are necessary for complete sentences. However, the word being tested (the blank) MUST be from the vocabulary list."
        : "";

    systemPrompt = `You are an expert language teacher creating fill-in-the-blank exercises. 
    You MUST use ${lang === "ar" ? "Egyptian Arabic (Masri)" : lang} ONLY. 
    ${langSpecificInstructions}
    Create natural, grammatically correct, and COMPLETE sentences that use the provided vocabulary.`;

    // Build list of words to avoid (already tested)
    const avoidWordsText = usedWords.length > 0
      ? `\nIMPORTANT: Do NOT use these words (already tested): ${usedWords.join(", ")}. Choose a DIFFERENT word from the vocabulary list.`
      : "";

    // Extract all unique words from vocabulary for GPT to use
    const vocabularyWords = new Set<string>();
    allCards.forEach(card => {
      const frontWords = card.front.trim().split(/\s+/).filter(w => w.length > 0);
      const backWords = card.back.trim().split(/\s+/).filter(w => w.length > 0);
      frontWords.forEach(w => vocabularyWords.add(w));
      backWords.forEach(w => vocabularyWords.add(w));
    });
    const vocabularyWordsList = Array.from(vocabularyWords).slice(0, 100).join(", "); // Limit to 100 for prompt

    if (mode === "easy") {
      prompt = `Create a fill-in-the-blank sentence using vocabulary from this list: ${vocabulary}
      
      CRITICAL: You MUST use ONLY words from this vocabulary list in your sentence: ${vocabularyWordsList}
      ${avoidWordsText}
      
      Requirements:
      - The sentence must be in ${lang === "ar" ? "Egyptian Arabic (Masri)" : lang}
      - The sentence MUST be COMPLETE and grammatically correct - it should make full sense even with the blank
      - Remove ONE word that appears EXACTLY in the vocabulary list above
      - Use ONLY words from the vocabulary list - do not invent new words
      - ${lang === "hi" ? "For Hindi: You may use common Hindi function words (auxiliary verbs like 'है', 'हैं', 'रही है', 'रहे हैं', particles like 'को', 'से', 'में', etc.) even if they are not in the vocabulary list, as these are necessary for grammatically complete sentences. However, the word being tested (the blank) MUST be from the vocabulary list. IMPORTANT: Place the blank in the MIDDLE of the sentence, NOT at the end, so that the sentence structure remains complete with words after the blank. For example, if testing 'लग', the sentence should be like 'क्या आपको अभी प्यास [BLANK] रही है?' not 'क्या आपको अभी प्यास [BLANK]?'. The sentence must be a complete, natural Hindi sentence." : "The context must make it clear what word should fill the blank. Place the blank in a position where the sentence structure remains complete and natural."}
      - Generate 3 plausible but incorrect options (grammatically possible but contextually wrong) - these should also be from the vocabulary list
      - Provide an English translation of the complete sentence (with the blank filled in), with the missing word/expression in **bold**
      - Return JSON: { "sentence": "sentence with [BLANK]", "correctAnswer": "correct word", "options": ["option1", "option2", "option3", "correctAnswer"], "translation": "English translation with **missing word** in bold" }`;
    } else {
      prompt = `Create a fill-in-the-blank sentence using vocabulary from this list: ${vocabulary}
      
      CRITICAL: You MUST use ONLY words from this vocabulary list in your sentence: ${vocabularyWordsList}
      ${avoidWordsText}
      
      Requirements:
      - The sentence must be in ${lang === "ar" ? "Egyptian Arabic (Masri)" : lang}
      - The sentence MUST be COMPLETE and grammatically correct - it should make full sense even with the blank
      - Remove ONE word that appears EXACTLY in the vocabulary list above
      - Use ONLY words from the vocabulary list - do not invent new words
      - ${lang === "hi" ? "For Hindi: You may use common Hindi function words (auxiliary verbs like 'है', 'हैं', 'रही है', 'रहे हैं', particles like 'को', 'से', 'में', etc.) even if they are not in the vocabulary list, as these are necessary for grammatically complete sentences. However, the word being tested (the blank) MUST be from the vocabulary list. IMPORTANT: Place the blank in the MIDDLE of the sentence, NOT at the end, so that the sentence structure remains complete with words after the blank. For example, if testing 'लग', the sentence should be like 'क्या आपको अभी प्यास [BLANK] रही है?' not 'क्या आपको अभी प्यास [BLANK]?'. The sentence must be a complete, natural Hindi sentence." : "The context must make it clear what word should fill the blank. Place the blank in a position where the sentence structure remains complete and natural."}
      - Provide an English translation of the complete sentence (with the blank filled in), with the missing word/expression in **bold**
      - Return JSON: { "sentence": "sentence with [BLANK]", "correctAnswer": "correct word", "translation": "English translation with **missing word** in bold" }`;
    }
  } else if (testType === "comprehension-written" || testType === "comprehension-audio") {
    systemPrompt = `You are an expert language teacher creating reading comprehension exercises.
    You MUST use ${lang === "ar" ? "Egyptian Arabic (Masri)" : lang} ONLY.
    ${lang === "ar" ? "NEVER use Modern Standard Arabic (MSA/Fusha). Use colloquial Egyptian Arabic with proper grammar." : ""}
    Create natural, engaging passages that incorporate the provided vocabulary.`;

    // Build list of words to avoid (already tested)
    const avoidWordsText = usedWords.length > 0
      ? `\nIMPORTANT: Do NOT use these words in the passage or question (already tested): ${usedWords.join(", ")}. Use DIFFERENT words from the vocabulary list.`
      : "";

    prompt = `Create a short reading comprehension passage (3-4 sentences) using vocabulary from this list: ${vocabulary}
    
    Requirements:
    - The passage must be in ${lang === "ar" ? "Egyptian Arabic (Masri)" : lang}
    - Incorporate at least 3-5 words from the vocabulary list naturally${avoidWordsText}
    - Create a comprehension question about the passage
    - Provide an English translation of the passage
    ${mode === "mcq" ? "- Generate 3 incorrect but plausible answer options\n- Return JSON: { \"passage\": \"text\", \"question\": \"question text\", \"correctAnswer\": \"answer\", \"options\": [\"option1\", \"option2\", \"option3\", \"correctAnswer\"], \"translation\": \"English translation of the passage\" }" : "- Return JSON: { \"passage\": \"text\", \"question\": \"question text\", \"correctAnswer\": \"answer\", \"translation\": \"English translation of the passage\" }"}`;
  } else if (testType === "dialogue") {
    systemPrompt = `You are an expert language teacher creating dialogue exercises.
    You MUST use ${lang === "ar" ? "Egyptian Arabic (Masri)" : lang} ONLY.
    ${lang === "ar" ? "NEVER use Modern Standard Arabic (MSA/Fusha). Use colloquial Egyptian Arabic with proper grammar." : ""}
    Create natural, conversational dialogues that use the provided vocabulary.`;

    // Build list of words to avoid (already tested)
    const avoidWordsText = usedWords.length > 0
      ? `\nIMPORTANT: Do NOT use these words in the dialogue (already tested): ${usedWords.join(", ")}. Use DIFFERENT words from the vocabulary list.`
      : "";

    prompt = `Create a dialogue scenario using vocabulary from this list: ${vocabulary}
    
    Requirements:
    - The dialogue must be in ${lang === "ar" ? "Egyptian Arabic (Masri)" : lang}
    - Provide context/setting for the conversation
    - Create a prompt where the user needs to respond appropriately
    - The response should use vocabulary from the list${avoidWordsText}
    - Provide an example of an appropriate response (but note: there can be multiple valid responses)
    - Return JSON: { "context": "setting/context", "prompt": "what the other person says or situation", "exampleResponse": "an example of an appropriate response (note: other valid responses are possible)" }`;
  }

  try {
    const modelName = "gemini-3.1-flash-lite";
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${geminiApiKey}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }]
          }
        ],
        systemInstruction: {
          parts: [{ text: systemPrompt }]
        },
        generationConfig: {
          temperature: 0.7,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      console.error("Gemini API error:", error);
      throw new Error(`Gemini API error: ${response.status}`);
    }

    const data = await response.json();
    const contentText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!contentText) {
      throw new Error("No content received from Gemini");
    }

    let content;
    try {
      content = typeof contentText === "string" ? JSON.parse(contentText) : contentText;
    } catch (parseErr) {
      throw new Error("Invalid JSON response from Gemini");
    }

    // Format response based on test type
    if (testType === "complete-sentence") {
      return {
        sentence: content.sentence.replace("[BLANK]", "_____"),
        correctAnswer: content.correctAnswer,
        options: mode === "easy" ? content.options : undefined,
        translation: content.translation || "", // English translation with bolded missing word
        metadata: {
          mode,
          wordTranslations, // Include word translations for clickable words feature
        },
      };
    } else if (testType === "comprehension-written" || testType === "comprehension-audio") {
      let audioUrl: string | null = null;

      // Generate audio for comprehension-audio tests
      // Note: We'll generate audio on-demand in the frontend using the existing /api/pronounce endpoint
      // This avoids large base64 encoding and keeps the API response small
      if (testType === "comprehension-audio") {
        // Set a flag to indicate audio should be generated
        audioUrl = "generate"; // Special flag for frontend to generate audio
      }

      return {
        passage: content.passage,
        question: content.question,
        correctAnswer: content.correctAnswer,
        options: mode === "mcq" ? content.options : undefined,
        audioUrl: audioUrl || undefined,
        translation: content.translation || "", // English translation of the passage
        metadata: {
          mode,
          wordTranslations, // Include word translations for clickable words feature
        },
      };
    } else if (testType === "dialogue") {
      // Extract vocabulary words for grading context
      const vocabularyWords = Array.from(new Set(
        allCards.flatMap(card => [
          ...card.front.trim().split(/\s+/).filter(w => w.length > 0),
          ...card.back.trim().split(/\s+/).filter(w => w.length > 0),
        ])
      )).slice(0, 50); // Limit to 50 words for API context

      return {
        context: content.context,
        prompt: content.prompt,
        exampleResponse: content.exampleResponse || content.correctAnswer, // Support both for backward compatibility
        metadata: {
          wordTranslations, // Include word translations for clickable words feature
          vocabulary: vocabularyWords, // Include vocabulary for AI grading
        },
      };
    }
  } catch (err: any) {
    console.error("Error generating test question:", err);
    throw new Error(`Failed to generate test question: ${err.message}`);
  }
}

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const url = new URL(req.url);
    const testType = url.searchParams.get("testType") as TestType;
    const lang = url.searchParams.get("lang");
    const deckIdsParam = url.searchParams.get("deckIds");
    const mode = url.searchParams.get("mode") || "normal";
    const usedWordsParam = url.searchParams.get("usedWords"); // Comma-separated list of words already tested

    if (!testType || !lang) {
      return NextResponse.json(
        { error: "testType and lang are required" },
        { status: 400 }
      );
    }

    if (!isAiAllowedForUser(user.email)) {
      return NextResponse.json(
        {
          error:
            "AI-powered tests and appeals are currently enabled for the site owner's account only. Learn mode, flashcards, SM-2 practice, and imports are free for everyone.",
        },
        { status: 403 }
      );
    }

    const quota = await checkAndIncrementQuota({
      userId: user.id,
      kind: "ai_daily",
      userLimit: Number(process.env.AI_DAILY_LIMIT || 40),
      periodType: "day",
    });
    if (!quota.allowed) {
      return NextResponse.json(
        { error: `Daily AI limit reached (${quota.limit}/day). Try again tomorrow.` },
        { status: 429 }
      );
    }

    const deckIds = deckIdsParam ? deckIdsParam.split(",").filter(Boolean) : [];
    const usedWords = usedWordsParam ? usedWordsParam.split(",").filter(Boolean) : [];

    const question = await generateTestQuestion(
      user.id,
      testType,
      lang,
      deckIds,
      mode as any,
      usedWords
    );

    return NextResponse.json(question);
  } catch (err: any) {
    console.error("[test/generate] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to generate test question" },
      { status: 500 }
    );
  }
}


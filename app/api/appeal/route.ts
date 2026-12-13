import { prisma } from "@/lib/db";
import { getCurrentUser, checkAndIncrementQuota, isAiAllowedForUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { z } from "zod";

// Normalize word for comparison (lowercase, trimmed)
function normalizeWord(word: string): string {
  return word.trim().toLowerCase();
}

// No need for complex detection - we receive the answer language directly from the frontend

// Preserve RTL for Arabic text
function preserveRTL(text: string, lang: string): string {
  if (lang === "ar") {
    // Use Unicode RTL marks to preserve direction
    return `\u202B${text}\u202C`; // RTL mark + text + pop directional formatting
  }
  return text;
}

// Extract key words from a phrase (for multi-word phrases)
function extractKeyWords(phrase: string): string[] {
  // Remove common words and get meaningful terms
  const stopWords = new Set(["the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with", "by", "is", "are", "was", "were"]);
  const words = phrase
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(w => w.length > 0 && !stopWords.has(w));
  return words;
}

// Check if two words/phrases are synonyms via WordsAPI (English only)
// Supports both direct WordsAPI and RapidAPI format
async function checkWordsAPI(word1: string, word2: string): Promise<boolean | null> {
  const apiKey = process.env.WORDSAPI_KEY || process.env.RAPIDAPI_KEY;
  if (!apiKey) {
    return null;
  }

  const normWord1 = normalizeWord(word1);
  const normWord2 = normalizeWord(word2);

  // Check if these are phrases (multiple words or contains hyphen)
  const isPhrase1 = /\s/.test(word1) || word1.includes("-");
  const isPhrase2 = /\s/.test(word2) || word2.includes("-");

  try {
    // Try RapidAPI format first (most common)
    const baseUrl = process.env.WORDSAPI_BASE_URL || "https://wordsapiv1.p.rapidapi.com";
    const headers: Record<string, string> = {
      "X-RapidAPI-Key": apiKey,
      "X-RapidAPI-Host": "wordsapiv1.p.rapidapi.com",
    };

    // For phrases, check if key words overlap or are synonyms
    if (isPhrase1 || isPhrase2) {
      const words1 = extractKeyWords(word1);
      const words2 = extractKeyWords(word2);

      // If phrases share key words, they might be equivalent
      const commonWords = words1.filter(w => words2.includes(w));
      if (commonWords.length > 0 && words1.length === words2.length && commonWords.length === words1.length) {
        return true;
      }

      // For now, if WordsAPI can't handle phrases well, return null to fall back to GPT
      return null;
    }

    // Get synonyms for word1
    const res1 = await fetch(`${baseUrl}/words/${encodeURIComponent(word1)}/synonyms`, {
      headers,
    });

    if (res1.ok) {
      const data1 = await res1.json();
      // Handle different response formats: synonyms array or word object with synonyms property
      const synonyms1 = (data1.synonyms || data1.word?.synonyms || []).map((s: string) => normalizeWord(s));

      if (synonyms1.includes(normWord2)) {
        return true;
      }
    }

    // Also check reverse (word2's synonyms)
    const res2 = await fetch(`${baseUrl}/words/${encodeURIComponent(word2)}/synonyms`, {
      headers,
    });

    if (res2.ok) {
      const data2 = await res2.json();
      // Handle different response formats
      const synonyms2 = (data2.synonyms || data2.word?.synonyms || []).map((s: string) => normalizeWord(s));

      if (synonyms2.includes(normWord1)) {
        return true;
      }
    }

    // Neither word has the other as a synonym
    return false;
  } catch (err) {
    console.error("[appeal:wordsapi-exception]", { error: err, word1, word2 });
    return null; // Return null on error so we can fall back to GPT
  }
}

// Check if two phrases are equivalent via GPT
async function checkGemini(userAnswer: string, expectedAnswer: string, lang: string): Promise<boolean> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Gemini API key not configured");
  }

  const langNames: Record<string, string> = {
    es: "Spanish",
    ar: "Arabic",
    hi: "Hindi",
    zh: "Chinese",
    fr: "French",
    en: "English",
  };
  const langName = langNames[lang] || lang;

  // Preserve RTL for Arabic text
  const userAnswerRTL = preserveRTL(userAnswer, lang);
  const expectedAnswerRTL = preserveRTL(expectedAnswer, lang);

  const prompt = `You are evaluating if two ${langName} phrases are equivalent/synonymous in meaning.

User answer: "${userAnswerRTL}"
Expected answer: "${expectedAnswerRTL}"

Are these phrases equivalent in meaning? Consider:
- Synonyms (e.g., "solar power" vs "solar energy")
- Minor grammatical variations (e.g., "I go" vs "I went" - NOT equivalent)
- Different but equivalent phrasings
${lang === "ar" ? "- Note: Text is in Arabic (RTL). Consider the meaning, not just exact word matching." : ""}

Respond with ONLY "yes" or "no" (lowercase).`;

  try {
    const modelName = "gemini-3.1-flash-lite";
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`, {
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
          parts: [{ text: "You are a language expert. Respond with only 'yes' or 'no'." }]
        },
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 10,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Gemini API error: ${errorText || response.statusText}`);
    }

    const data = await response.json();
    const answer = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim().toLowerCase() || "";
    return answer === "yes";
  } catch (err) {
    console.error("Gemini API error:", err);
    throw err;
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // Verify prisma is available
    if (!prisma) {
      throw new Error("Prisma client not initialized");
    }

    // Verify SynonymCache model exists
    if (!prisma.synonymCache) {
      throw new Error("SynonymCache model not available. Please restart the dev server after schema changes.");
    }

    const schema = z.object({
      userAnswer: z.string().min(1),
      expectedAnswer: z.string().min(1),
      lang: z.enum(["es", "ar", "hi", "zh", "fr", "en"]).optional(), // Optional - we'll detect it
      cardId: z.string().min(1),
    });

    const json = await req.json();
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { userAnswer, expectedAnswer, cardId, lang } = parsed.data;

    const card = await prisma.card.findFirst({
      where: { id: cardId, userId: user.id },
      select: { lang: true },
    });
    if (!card) {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }

    const resolvedLang: "es" | "ar" | "hi" | "zh" | "fr" | "en" = lang || (card.lang as any);

    // Normalize words for cache lookup
    const norm1 = normalizeWord(userAnswer);
    const norm2 = normalizeWord(expectedAnswer);

    // Ensure consistent ordering (alphabetical)
    const [word1, word2] = norm1 < norm2 ? [norm1, norm2] : [norm2, norm1];

    // Check cache first (cache hits are free)
    const cached = await prisma.synonymCache.findUnique({
      where: {
        lang_word1_word2: {
          lang: resolvedLang,
          word1,
          word2,
        },
      },
    });

    if (cached) {
      return NextResponse.json({
        approved: cached.approved,
        source: cached.source,
        cached: true,
      });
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

    // Not in cache, check APIs
    let approved = false;
    let source = "gemini";

    // For English, try WordsAPI first, then Gemini as backup
    if (resolvedLang === "en") {
      const wordsApiResult = await checkWordsAPI(userAnswer, expectedAnswer);
      if (wordsApiResult === true) {
        // WordsAPI found a match - use it
        approved = true;
        source = "wordsapi";
      } else {
        // WordsAPI didn't find a match (false) or failed (null) - check Gemini as backup
        approved = await checkGemini(userAnswer, expectedAnswer, resolvedLang);
        source = "gemini";
      }
    } else {
      // Non-English: use Gemini directly
      approved = await checkGemini(userAnswer, expectedAnswer, resolvedLang);
      source = "gemini";
    }

    // Cache the result
    await prisma.synonymCache.create({
      data: {
        lang: resolvedLang,
        word1,
        word2,
        approved,
        source,
      },
    });

    // If approved, update the card's grade (treat as correct - grade 5)
    // Note: The frontend will handle re-grading via the grade API

    return NextResponse.json({
      approved,
      source,
      cached: false,
    });
  } catch (err: any) {
    console.error("/api/appeal error:", err);
    return NextResponse.json(
      { error: err?.message || "Server error" },
      { status: 500 }
    );
  }
}


import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, checkAndIncrementQuota, isAiAllowedForUser } from "@/lib/auth";

// Preserve RTL for Arabic text
function preserveRTL(text: string, lang: string): string {
  if (lang === "ar") {
    return `\u202B${text}\u202C`;
  }
  return text;
}

// Grade a dialogue response using AI
async function gradeDialogueResponse(
  context: string,
  prompt: string,
  userResponse: string,
  lang: string,
  vocabulary?: string[]
): Promise<{ isCorrect: boolean; feedback?: string }> {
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

  // Preserve RTL for Arabic/Hindi text
  const contextRTL = preserveRTL(context, lang);
  const promptRTL = preserveRTL(prompt, lang);
  const userResponseRTL = preserveRTL(userResponse, lang);

  const vocabularyText = vocabulary && vocabulary.length > 0
    ? `\n\nRelevant vocabulary that should be used: ${vocabulary.slice(0, 20).join(", ")}`
    : "";

  const systemPrompt = `You are an expert language teacher evaluating dialogue responses. 
You MUST evaluate responses in ${langName} (${lang === "ar" ? "Egyptian Arabic (Masri)" : lang}).
${lang === "ar" ? "NEVER use Modern Standard Arabic (MSA/Fusha) as a reference." : ""}

Evaluate whether the user's response is:
1. Grammatically correct
2. Contextually appropriate for the dialogue
3. Natural and conversational
4. Uses appropriate vocabulary for the situation

Respond with ONLY a JSON object: { "isCorrect": true/false, "feedback": "brief explanation" }`;

  const userPrompt = `Evaluate this dialogue response:

Context: ${contextRTL}
Prompt/Situation: ${promptRTL}
User's Response: "${userResponseRTL}"${vocabularyText}

Is the user's response appropriate, grammatically correct, and natural for this dialogue context?
${lang === "ar" ? "Note: Text is in Arabic (RTL). Consider the meaning and appropriateness, not just exact word matching." : ""}

Respond with JSON: { "isCorrect": true/false, "feedback": "brief explanation in English" }`;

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
            parts: [{ text: userPrompt }]
          }
        ],
        systemInstruction: {
          parts: [{ text: systemPrompt }]
        },
        generationConfig: {
          temperature: 0.3,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Gemini API error: ${errorText || response.statusText}`);
    }

    const data = await response.json();
    const content = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!content) {
      throw new Error("No content received from Gemini");
    }

    let result;
    try {
      result = typeof content === "string" ? JSON.parse(content) : content;
    } catch (parseErr) {
      console.error("Failed to parse Gemini response:", content);
      throw new Error("Invalid JSON response from Gemini");
    }

    return {
      isCorrect: result.isCorrect === true,
      feedback: result.feedback || undefined,
    };
  } catch (err: any) {
    console.error("[test/grade-dialogue] Error:", err);
    throw err;
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const schema = z.object({
      context: z.string().min(1),
      prompt: z.string().min(1),
      userResponse: z.string().min(1),
      lang: z.string().min(1),
      vocabulary: z.array(z.string()).optional(),
    });

    const json = await req.json();
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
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

    const { context, prompt, userResponse, lang, vocabulary } = parsed.data;

    const result = await gradeDialogueResponse(
      context,
      prompt,
      userResponse,
      lang,
      vocabulary
    );

    return NextResponse.json(result);
  } catch (err: any) {
    console.error("[test/grade-dialogue] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to grade dialogue response" },
      { status: 500 }
    );
  }
}


import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: any = null;
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    // Verify testHistory model is available
    if (!prisma.testHistory) {
      console.error("[test/history] testHistory model not available in Prisma client");
      return NextResponse.json(
        { error: "TestHistory model not available. Please restart the server and run 'npx prisma generate'." },
        { status: 500 }
      );
    }

    body = await req.json();
    const {
      testType,
      lang,
      deckIds,
      question,
      correctAnswer,
      userAnswer,
      isCorrect,
      mode,
      metadata,
    } = body;

    console.log("[test/history] Received request:", { testType, lang, hasQuestion: !!question, hasCorrectAnswer: !!correctAnswer });

    if (!testType || !lang || !question || !correctAnswer) {
      console.error("[test/history] Missing required fields:", { testType, lang, hasQuestion: !!question, hasCorrectAnswer: !!correctAnswer });
      return NextResponse.json(
        { error: "Missing required fields", received: { testType, lang, hasQuestion: !!question, hasCorrectAnswer: !!correctAnswer } },
        { status: 400 }
      );
    }

    // Handle metadata - it might already be a string from the frontend
    let metadataString: string | null = null;
    if (metadata) {
      if (typeof metadata === 'string') {
        metadataString = metadata;
      } else {
        metadataString = JSON.stringify(metadata);
      }
    }

    const testHistory = await prisma.testHistory.create({
      data: {
        userId: user.id,
        testType,
        lang,
        deckIds: JSON.stringify(deckIds || []),
        question,
        correctAnswer,
        userAnswer: userAnswer || null,
        isCorrect: isCorrect !== undefined ? isCorrect : null,
        mode: mode || null,
        metadata: metadataString,
      },
    });

    console.log("[test/history] Successfully saved test:", testHistory.id);
    return NextResponse.json(testHistory);
  } catch (err: any) {
    console.error("[test/history] Error:", err);
    console.error("[test/history] Error details:", err?.message, err?.stack);
    if (body) {
      console.error("[test/history] Request body:", JSON.stringify(body, null, 2));
    }
    return NextResponse.json(
      { error: "Failed to save test history", details: err?.message || "Unknown error" },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const url = new URL(req.url);
    const lang = url.searchParams.get("lang");
    const testType = url.searchParams.get("testType");
    const limit = parseInt(url.searchParams.get("limit") || "50");

    const where: any = { userId: user.id };
    if (lang) where.lang = lang;
    if (testType) where.testType = testType;

    const history = await prisma.testHistory.findMany({
      where,
      orderBy: { takenAt: "desc" },
      take: limit,
    });

    return NextResponse.json(history);
  } catch (err: any) {
    console.error("[test/history] Error:", err);
    return NextResponse.json(
      { error: "Failed to fetch test history" },
      { status: 500 }
    );
  }
}


import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const url = new URL(req.url);
    const lang = url.searchParams.get("lang");

    const where = lang
      ? { userId: user.id, lang, suspended: false }
      : { userId: user.id, suspended: false };

    // Total cards
    const totalCards = await prisma.card.count({ where });

    // Total decks (filtered by lang if provided)
    const totalDecks = await prisma.deck.count({
      where: { userId: user.id, ...(lang ? { lang } : {}) },
    });

    // Average mastery - use aggregate instead of groupBy with empty by
    const masteryStats = await prisma.card.aggregate({
      where,
      _avg: { mastery: true },
      _count: true,
    });

    // Cards by mastery level
    const lowMastery = await prisma.card.count({
      where: { ...where, mastery: { lt: 0.3 } },
    });
    const mediumMastery = await prisma.card.count({
      where: { ...where, mastery: { gte: 0.3, lt: 0.7 } },
    });
    const highMastery = await prisma.card.count({
      where: { ...where, mastery: { gte: 0.7 } },
    });

    // Cards needing attention (low mastery or not reviewed recently)
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const needsAttention = await prisma.card.count({
      where: {
        ...where,
        OR: [
          { mastery: { lt: 0.5 } },
          { updatedAt: { lt: weekAgo } },
        ],
      },
    });

    // Recent activity (reviews in last 7 days)
    const recentReviews = await prisma.reviewHistory.count({
      where: {
        reviewedAt: { gte: weekAgo },
        card: {
          userId: user.id,
          ...(lang ? { lang } : {}),
        },
      },
    });

    // Recent practiced decks (last 5 unique decks from reviews in last 7 days)
    const recentReviewHistory = await prisma.reviewHistory.findMany({
      where: {
        reviewedAt: { gte: weekAgo },
        card: {
          userId: user.id,
          ...(lang ? { lang } : {}),
        },
      },
      select: {
        card: {
          select: {
            deckId: true,
            deck: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
        reviewedAt: true,
      },
      orderBy: {
        reviewedAt: "desc",
      },
      take: 100, // Get more to find unique decks
    });

    // Get unique decks with their most recent review time
    const deckReviewMap = new Map<string, { name: string; lastReviewed: Date }>();
    recentReviewHistory.forEach((review) => {
      const deckId = review.card.deckId;
      if (deckId && review.card.deck) {
        const existing = deckReviewMap.get(deckId);
        if (!existing || review.reviewedAt > existing.lastReviewed) {
          deckReviewMap.set(deckId, {
            name: review.card.deck.name,
            lastReviewed: review.reviewedAt,
          });
        }
      }
    });

    // Sort by most recent and take top 5
    const recentPracticedDecks = Array.from(deckReviewMap.entries())
      .map(([id, data]) => ({ id, name: data.name, lastReviewed: data.lastReviewed }))
      .sort((a, b) => b.lastReviewed.getTime() - a.lastReviewed.getTime())
      .slice(0, 5);

    // Test history (last 7 days)
    let testStats = {
      total: 0,
      correct: 0,
      incorrect: 0,
      byType: {
        "complete-sentence": 0,
        "comprehension-written": 0,
        "comprehension-audio": 0,
        "dialogue": 0,
      },
      recentTests: [] as Array<{
        id: string;
        testType: string;
        question: string;
        isCorrect: boolean | null;
        takenAt: Date | string;
      }>,
    };

    try {
      const testHistoryWhere: any = {
        userId: user.id,
        takenAt: { gte: weekAgo },
      };
      if (lang) {
        testHistoryWhere.lang = lang;
      }
      
      const recentTests = await prisma.testHistory.findMany({
        where: testHistoryWhere,
        orderBy: { takenAt: "desc" },
        take: 10,
      });

      testStats = {
        total: recentTests.length,
        correct: recentTests.filter((t) => t.isCorrect === true).length,
        incorrect: recentTests.filter((t) => t.isCorrect === false).length,
        byType: {
          "complete-sentence": recentTests.filter((t) => t.testType === "complete-sentence").length,
          "comprehension-written": recentTests.filter((t) => t.testType === "comprehension-written").length,
          "comprehension-audio": recentTests.filter((t) => t.testType === "comprehension-audio").length,
          "dialogue": recentTests.filter((t) => t.testType === "dialogue").length,
        },
        recentTests: recentTests.slice(0, 5).map((t) => ({
          id: t.id,
          testType: t.testType,
          question: t.question,
          isCorrect: t.isCorrect,
          takenAt: t.takenAt,
        })),
      };
    } catch (testHistoryError: any) {
      console.error("[dashboard-stats] Error fetching test history:", testHistoryError?.message, testHistoryError?.stack);
      // Continue with empty testStats
    }

    // Cards by language (if no lang filter)
    let cardsByLang: { lang: string; count: number }[] = [];
    if (!lang) {
      const langStats = await prisma.card.groupBy({
        by: ["lang"],
        where: { userId: user.id, suspended: false },
        _count: true,
      });
      cardsByLang = langStats.map((s) => ({
        lang: s.lang,
        count: s._count,
      }));
    }

    // Average mastery
    const avgMastery = masteryStats._avg.mastery ?? 0;

    // Cards due soon (next 24 hours)
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const dueSoon = await prisma.card.count({
      where: {
        ...where,
        due: { lte: tomorrow, gt: now },
      },
    });

    // Decks with average mastery (filtered by lang if provided)
    const deckWhere = lang
      ? { userId: user.id, lang, cards: { some: { userId: user.id, suspended: false } } }
      : { userId: user.id, cards: { some: { userId: user.id, suspended: false } } };
    const decks = await prisma.deck.findMany({
      where: deckWhere,
      include: {
        cards: {
          where: { suspended: false },
          select: { mastery: true },
        },
      },
    });

    const decksWithMastery = decks
      .map((deck) => {
        if (deck.cards.length === 0) return null;
        const avgMastery = deck.cards.reduce((sum, card) => sum + (card.mastery || 0), 0) / deck.cards.length;
        return {
          id: deck.id,
          name: deck.name,
          avgMastery,
          cardCount: deck.cards.length,
        };
      })
      .filter((d): d is NonNullable<typeof d> => d !== null)
      .sort((a, b) => b.avgMastery - a.avgMastery);

    // Time-series data: Reconstruct cumulative mastery state for each day
    // Get all cards and their review history
    const allCards = await prisma.card.findMany({
      where,
      select: { id: true },
    });
    const cardIds = allCards.map(c => c.id);

    // Get all reviews for these cards (going back further to reconstruct history)
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
    const allReviews = await prisma.reviewHistory.findMany({
      where: {
        cardId: { in: cardIds },
        reviewedAt: { gte: sixtyDaysAgo },
      },
      select: {
        cardId: true,
        reviewedAt: true,
        masteryAfter: true,
      },
      orderBy: { reviewedAt: "asc" },
    });

    // Build a map of cardId -> reviews sorted by date
    const cardReviewsMap = new Map<string, Array<{ date: Date; mastery: number }>>();
    allReviews.forEach((review) => {
      if (!cardReviewsMap.has(review.cardId)) {
        cardReviewsMap.set(review.cardId, []);
      }
      cardReviewsMap.get(review.cardId)!.push({
        date: new Date(review.reviewedAt),
        mastery: review.masteryAfter ?? 0,
      });
    });

    // For each day in the last 30 days, calculate cumulative mastery distribution
    const masteryTimeSeries = [];
    for (let i = 29; i >= 0; i--) {
      const date = new Date(now);
      date.setDate(date.getDate() - i);
      date.setHours(23, 59, 59, 999); // End of day
      const dateKey = date.toISOString().split("T")[0];
      
      // For each card, find its mastery state on this day
      let low = 0;
      let medium = 0;
      let high = 0;

      cardIds.forEach((cardId) => {
        const reviews = cardReviewsMap.get(cardId) || [];
        
        // Find the most recent review on or before this date
        let mastery = 0; // Default to 0 if never reviewed
        const relevantReview = reviews
          .filter(r => r.date <= date)
          .sort((a, b) => b.date.getTime() - a.date.getTime())[0];
        
        if (relevantReview) {
          mastery = relevantReview.mastery;
        }
        
        // Categorize
        if (mastery < 0.3) {
          low++;
        } else if (mastery < 0.7) {
          medium++;
        } else {
          high++;
        }
      });
      
      masteryTimeSeries.push({
        date: dateKey,
        day: date.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        low,
        medium,
        high,
      });
    }

    // Also calculate daily changes (for toggle)
    const dailyChanges = [];
    for (let i = 29; i >= 0; i--) {
      const date = new Date(now);
      date.setDate(date.getDate() - i);
      date.setHours(0, 0, 0, 0);
      const dateKey = date.toISOString().split("T")[0];
      
      // Count reviews that happened on this specific day
      const dayStart = new Date(date);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(date);
      dayEnd.setHours(23, 59, 59, 999);
      
      const dayReviews = allReviews.filter(r => {
        const reviewDate = new Date(r.reviewedAt);
        return reviewDate >= dayStart && reviewDate <= dayEnd;
      });
      
      let low = 0;
      let medium = 0;
      let high = 0;
      
      dayReviews.forEach((review) => {
        const mastery = review.masteryAfter ?? 0;
        if (mastery < 0.3) {
          low++;
        } else if (mastery < 0.7) {
          medium++;
        } else {
          high++;
        }
      });
      
      dailyChanges.push({
        date: dateKey,
        day: date.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        low,
        medium,
        high,
      });
    }

    return NextResponse.json({
      totalCards,
      totalDecks,
      avgMastery,
      masteryDistribution: {
        low: lowMastery,
        medium: mediumMastery,
        high: highMastery,
      },
      needsAttention,
      recentReviews,
      recentPracticedDecks,
      testStats,
      cardsByLang,
      dueSoon,
      decksByMastery: decksWithMastery,
      masteryTimeSeries,
      masteryTimeSeriesDaily: dailyChanges,
    });
  } catch (err: any) {
    console.error("[dashboard-stats] Error:", err);
    console.error("[dashboard-stats] Error details:", err?.message, err?.stack);
    return NextResponse.json({ 
      error: "Server error", 
      details: err?.message || "Unknown error",
      stack: process.env.NODE_ENV === "development" ? err?.stack : undefined
    }, { status: 500 });
  }
}


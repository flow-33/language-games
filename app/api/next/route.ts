import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Returns the next due flashcard for practice. If no cards are due, returns null.
// If allowReview=true, returns any card (even if not due) for review.
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const lang = url.searchParams.get("lang") || "es";
  const deckIdsParam = url.searchParams.get("deckIds");
  const allowReview = url.searchParams.get("allowReview") === "true";
  const deckIds = deckIdsParam ? deckIdsParam.split(",").map((s) => s.trim()).filter(Boolean) : null;
  
  const where: any = {
    userId: user.id,
    suspended: false,
    ...(lang ? { lang } : {}),
    ...(deckIds && deckIds.length ? { deckId: { in: deckIds } } : {}),
  };
  
  // Only filter by due date if not allowing review
  if (!allowReview) {
    where.due = { lte: new Date() };
  }
  
  // When allowing review, randomize selection to avoid always returning the same card
  // We'll get all matching cards and pick one randomly
  let c;
  if (allowReview) {
    const allCards = await prisma.card.findMany({
      where,
      select: {
        id: true,
        lang: true,
        front: true,
        back: true,
        deckId: true,
        ease: true,
        interval: true,
        repCount: true,
        due: true,
        mastery: true,
        perfectFrontToBack: true,
        perfectBackToFront: true,
        deck: {
          select: {
            name: true,
          },
        },
      },
    });
    // Randomly select one card
    if (allCards.length > 0) {
      c = allCards[Math.floor(Math.random() * allCards.length)];
    } else {
      c = null;
    }
  } else {
    c = await prisma.card.findFirst({
      where,
      orderBy: { due: "asc" },
      select: {
        id: true,
        lang: true,
        front: true,
        back: true,
        deckId: true,
        ease: true,
        interval: true,
        repCount: true,
        due: true,
        mastery: true,
        perfectFrontToBack: true,
        perfectBackToFront: true,
        deck: {
          select: {
            name: true,
          },
        },
      },
    });
  }
  
  // Transform to include deckName for easier access
  if (c) {
    const { deck, ...cardData } = c;
    return NextResponse.json({
      ...cardData,
      deckName: deck?.name || null,
    });
  }
  
  return NextResponse.json(null);
}
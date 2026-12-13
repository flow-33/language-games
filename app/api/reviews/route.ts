import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Returns the review history for a specific card
export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const url = new URL(req.url);
    const cardId = url.searchParams.get("cardId");
    
    if (!cardId) {
      return NextResponse.json({ error: "cardId is required" }, { status: 400 });
    }
    
    // Check if reviewHistory model exists (in case Prisma client wasn't regenerated)
    if (!prisma.reviewHistory) {
      console.error("[reviews] reviewHistory model not available. Please restart the dev server after running 'npx prisma generate'");
      return NextResponse.json({ error: "ReviewHistory model not available. Please restart the dev server." }, { status: 500 });
    }

    const owned = await prisma.card.findFirst({
      where: { id: cardId, userId: user.id },
      select: { id: true },
    });
    if (!owned) {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }
    
    const reviews = await prisma.reviewHistory.findMany({
      where: { cardId, card: { userId: user.id } },
      orderBy: { attemptNumber: "asc" },
      select: {
        id: true,
        attemptNumber: true,
        grade: true,
        type: true,
        direction: true,
        oldEase: true,
        oldInterval: true,
        oldRepCount: true,
        masteryBefore: true,
        newEase: true,
        newInterval: true,
        newRepCount: true,
        masteryAfter: true,
        reviewedAt: true,
      }
    });
    
    return NextResponse.json(reviews);
  } catch (err) {
    console.error("[reviews] Error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// Deletes a specific review (used when an appeal is approved)
export async function DELETE(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const url = new URL(req.url);
    const deleteId = url.searchParams.get("deleteId");
    
    if (!deleteId) {
      return NextResponse.json({ error: "deleteId is required" }, { status: 400 });
    }
    
    const deleted = await prisma.reviewHistory.deleteMany({
      where: { id: deleteId, card: { userId: user.id } }
    });
    if (deleted.count === 0) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }
    
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[reviews:delete] Error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}


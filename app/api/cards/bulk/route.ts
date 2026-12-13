import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { z } from "zod";

const schema = z.object({
  updates: z
    .array(
      z.object({
        id: z.string().min(1),
        front: z.string().trim().min(1).optional(),
        back: z.string().trim().min(1).optional(),
        deckId: z.string().nullable().optional(),
      })
    )
    .min(1),
});

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const json = await req.json().catch(() => ({}));
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const { updates } = parsed.data;
    const cardIds = Array.from(new Set(updates.map((u) => u.id)));
    const ownedCards = await prisma.card.findMany({
      where: { id: { in: cardIds }, userId: user.id },
      select: { id: true },
    });
    if (ownedCards.length !== cardIds.length) {
      return NextResponse.json(
        { error: "One or more cards not found" },
        { status: 404 }
      );
    }

    const targetDeckIds = Array.from(
      new Set(
        updates
          .map((u) => u.deckId)
          .filter((d): d is string => typeof d === "string" && d.length > 0)
      )
    );
    if (targetDeckIds.length > 0) {
      const ownedDecks = await prisma.deck.findMany({
        where: { id: { in: targetDeckIds }, userId: user.id },
        select: { id: true },
      });
      if (ownedDecks.length !== targetDeckIds.length) {
        return NextResponse.json(
          { error: "Target deck not found" },
          { status: 404 }
        );
      }
    }

    await prisma.$transaction(
      updates.map((u) =>
        prisma.card.update({
          where: { id: u.id },
          data: {
            ...(u.front !== undefined ? { front: u.front } : {}),
            ...(u.back !== undefined ? { back: u.back } : {}),
            ...(u.deckId !== undefined ? { deckId: u.deckId } : {}),
          },
        })
      )
    );
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    if (err?.code === "P2002") {
      return NextResponse.json(
        { error: "Duplicate front value in target deck." },
        { status: 409 }
      );
    }
    if (err?.code === "P2025") {
      return NextResponse.json({ error: "Card not found." }, { status: 404 });
    }
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

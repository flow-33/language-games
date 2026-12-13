import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { z } from "zod";

const schema = z.object({
  cards: z
    .array(
      z.object({
        id: z.string().min(1),
        front: z.string().min(1).optional(),
        back: z.string().min(1).optional(),
        suspended: z.boolean().optional(),
        tags: z.array(z.string()).optional(),
      })
    )
    .min(1),
});

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const updates = parsed.data.cards;
    const cardIds = Array.from(new Set(updates.map((c) => c.id)));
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

    await prisma.$transaction(
      updates.map((c) =>
        prisma.card.update({
          where: { id: c.id },
          data: {
            ...(c.front !== undefined ? { front: c.front } : {}),
            ...(c.back !== undefined ? { back: c.back } : {}),
            ...(c.suspended !== undefined ? { suspended: c.suspended } : {}),
            ...(c.tags !== undefined ? { tags: JSON.stringify(c.tags) } : {}),
          },
        })
      )
    );
    return NextResponse.json({ ok: true, updated: updates.length });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

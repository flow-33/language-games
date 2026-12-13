import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { z } from "zod";

const createCardSchema = z.object({
  lang: z.enum(["es", "ar", "hi", "zh", "fr"]),
  front: z.string().trim().min(1),
  back: z.string().trim().min(1),
  deckIds: z.array(z.string()).optional(),
});

const patchCardSchema = z.object({
  id: z.string().min(1),
  front: z.string().trim().min(1, "Front cannot be empty").optional(),
  back: z.string().trim().min(1, "Back cannot be empty").optional(),
  deckId: z.string().nullable().optional(),
});

// Handle POST requests to create new flashcards.
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const json = await req.json();
    const parsed = createCardSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const { lang, front, back, deckIds } = parsed.data;

    if (deckIds && deckIds.length > 0) {
      const ownedDecks = await prisma.deck.findMany({
        where: { id: { in: deckIds }, userId: user.id },
        select: { id: true },
      });
      if (ownedDecks.length !== new Set(deckIds).size) {
        return NextResponse.json(
          { error: "One or more decks not found" },
          { status: 404 }
        );
      }

      const cards = await Promise.all(
        deckIds.map((deckId) =>
          prisma.card.create({
            data: {
              userId: user.id,
              lang,
              front,
              back,
              tags: JSON.stringify([]),
              deckId,
            },
          })
        )
      );
      return NextResponse.json(cards[0]);
    } else {
      const card = await prisma.card.create({
        data: {
          userId: user.id,
          lang,
          front,
          back,
          tags: JSON.stringify([]),
        },
      });
      return NextResponse.json(card);
    }
  } catch (err: any) {
    if (err?.code === "P2002") {
      return NextResponse.json(
        { error: "A card with this front already exists in this deck." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// Handle PATCH requests to update a single card inline.
export async function PATCH(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const json = await req.json().catch(() => ({}));
    const parsed = patchCardSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { id, front, back, deckId } = parsed.data;
    const existing = await prisma.card.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }

    if (deckId) {
      const targetDeck = await prisma.deck.findFirst({
        where: { id: deckId, userId: user.id },
        select: { id: true },
      });
      if (!targetDeck) {
        return NextResponse.json({ error: "Target deck not found" }, { status: 404 });
      }
    }

    const data: { front?: string; back?: string; deckId?: string | null } = {};
    if (front !== undefined) data.front = front;
    if (back !== undefined) data.back = back;
    if (deckId !== undefined) data.deckId = deckId;

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    const updated = await prisma.card.update({
      where: { id },
      data,
    });

    return NextResponse.json(updated);
  } catch (err: any) {
    if (err?.code === "P2002") {
      return NextResponse.json(
        { error: "A card with this front already exists in this deck." },
        { status: 409 }
      );
    }
    if (err?.code === "P2025") {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// Handle DELETE requests to delete a single card (?id=) or multiple cards (?ids= or JSON { ids })
export async function DELETE(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const url = new URL(req.url);
    const cardId = url.searchParams.get("id");
    const idsParam = url.searchParams.get("ids");

    let ids: string[] = [];
    if (cardId) {
      ids = [cardId];
    } else if (idsParam) {
      ids = idsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else {
      const json = await req.json().catch(() => null);
      if (json && Array.isArray(json.ids)) {
        ids = json.ids.filter(
          (x: unknown): x is string => typeof x === "string" && x.length > 0
        );
      }
    }

    if (ids.length === 0) {
      return NextResponse.json({ error: "Card ID(s) required" }, { status: 400 });
    }

    const result = await prisma.card.deleteMany({
      where: { id: { in: ids }, userId: user.id },
    });

    if (ids.length === 1 && cardId && result.count === 0) {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, deletedCount: result.count });
  } catch (err: any) {
    if (err?.code === "P2025") {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const LANG_ENUM = z.enum(["es", "ar", "hi", "zh", "fr"]);

const createDeckSchema = z.object({
  name: z.string().trim().min(1, "Deck name is required").max(120),
  lang: LANG_ENUM,
  description: z.string().optional(),
});

const patchDeckSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, "Deck name cannot be empty").max(120).optional(),
  lang: LANG_ENUM.optional(),
  description: z.string().nullable().optional(),
});

// Lists decks for the authenticated user. Optional filters: lang
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const lang = url.searchParams.get("lang");
  const decks = await prisma.deck.findMany({
    where: { userId: user.id, ...(lang ? { lang } : {}) },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      lang: true,
      _count: {
        select: {
          cards: {
            where: { suspended: false },
          },
        },
      },
    },
  });

  const decksWithCount = decks.map((deck) => ({
    id: deck.id,
    name: deck.name,
    lang: deck.lang,
    cardCount: deck._count.cards,
  }));

  return NextResponse.json(decksWithCount);
}

// Create a new deck
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const json = await req.json().catch(() => ({}));
    const parsed = createDeckSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid deck data", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { name, lang, description } = parsed.data;
    const deck = await prisma.deck.create({
      data: { userId: user.id, name, lang, description },
    });

    return NextResponse.json(
      { id: deck.id, name: deck.name, lang: deck.lang, cardCount: 0 },
      { status: 201 }
    );
  } catch (err: any) {
    if (err?.code === "P2002") {
      return NextResponse.json(
        { error: "A deck with this name already exists for this language." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// Rename / update a deck
export async function PATCH(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const json = await req.json().catch(() => ({}));
    const parsed = patchDeckSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid deck update", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { id, name, lang, description } = parsed.data;
    if (name === undefined && lang === undefined && description === undefined) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    const existing = await prisma.deck.findFirst({
      where: { id, userId: user.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Deck not found" }, { status: 404 });
    }

    const data: { name?: string; lang?: string; description?: string | null } = {};
    if (name !== undefined) data.name = name;
    if (lang !== undefined) data.lang = lang;
    if (description !== undefined) data.description = description;

    let updated;
    if (lang !== undefined && lang !== existing.lang) {
      const [deckResult] = await prisma.$transaction([
        prisma.deck.update({ where: { id }, data }),
        prisma.card.updateMany({
          where: { deckId: id, userId: user.id },
          data: { lang },
        }),
      ]);
      updated = deckResult;
    } else {
      updated = await prisma.deck.update({ where: { id }, data });
    }

    const cardCount = await prisma.card.count({
      where: { deckId: id, userId: user.id, suspended: false },
    });

    return NextResponse.json({
      id: updated.id,
      name: updated.name,
      lang: updated.lang,
      description: updated.description,
      cardCount,
    });
  } catch (err: any) {
    if (err?.code === "P2002") {
      return NextResponse.json(
        { error: "A deck with this name already exists for this language." },
        { status: 409 }
      );
    }
    if (err?.code === "P2025") {
      return NextResponse.json({ error: "Deck not found" }, { status: 404 });
    }
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// Delete a deck (unassigning cards by default, or deleting cards if mode=deleteCards)
export async function DELETE(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    const mode = url.searchParams.get("mode") || "unassign";

    if (!id) {
      return NextResponse.json({ error: "Deck ID is required" }, { status: 400 });
    }

    const existing = await prisma.deck.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Deck not found" }, { status: 404 });
    }

    if (mode === "deleteCards") {
      await prisma.$transaction([
        prisma.card.deleteMany({ where: { deckId: id, userId: user.id } }),
        prisma.deck.delete({ where: { id } }),
      ]);
    } else {
      await prisma.$transaction([
        prisma.card.updateMany({
          where: { deckId: id, userId: user.id },
          data: { deckId: null },
        }),
        prisma.deck.delete({ where: { id } }),
      ]);
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    if (err?.code === "P2025") {
      return NextResponse.json({ error: "Deck not found" }, { status: 404 });
    }
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

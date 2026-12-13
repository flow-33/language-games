import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { parseCSVorTSV, extractVocabCards } from "@/lib/csv-parser";
import { NextResponse } from "next/server";
import { z } from "zod";

const cardItemSchema = z.object({
  front: z.string().trim().min(1),
  back: z.string().trim().min(1),
});

const schema = z.object({
  lang: z.string().min(2),
  deckName: z.string().min(1),
  content: z.string().optional(),
  cards: z.array(cardItemSchema).optional(),
  mode: z.enum(["vocab_only", "all"]).default("vocab_only"),
});

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const json = await req.json();
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request format", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const { lang, deckName, content, cards: rawCards, mode } = parsed.data;

    let pairs: { front: string; back: string }[] = [];

    if (rawCards && rawCards.length > 0) {
      pairs = rawCards;
    } else if (content && content.trim()) {
      const rows = parseCSVorTSV(content);
      const extracted = extractVocabCards(rows, mode);
      pairs = extracted.map((c) => ({ front: c.front, back: c.back }));
    }

    if (pairs.length === 0) {
      return NextResponse.json(
        { error: "No valid term/definition rows found" },
        { status: 400 }
      );
    }

    const deck = await prisma.deck.upsert({
      where: { user_name_lang: { userId: user.id, name: deckName, lang } },
      update: {},
      create: { userId: user.id, name: deckName, lang },
    });

    let insertedOrUpdated = 0;
    for (const { front, back } of pairs) {
      await prisma.card.upsert({
        where: {
          user_lang_front_deck: {
            userId: user.id,
            lang,
            front,
            deckId: deck.id,
          },
        },
        update: { back },
        create: {
          userId: user.id,
          lang,
          front,
          back,
          tags: JSON.stringify([]),
          deckId: deck.id,
        },
      });
      insertedOrUpdated++;
    }

    return NextResponse.json({
      ok: true,
      inserted: insertedOrUpdated,
      deckId: deck.id,
    });
  } catch (err: any) {
    console.error("/api/import error", err);
    return NextResponse.json(
      { error: err?.message || "Server error" },
      { status: 500 }
    );
  }
}

import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isLangCode } from "@/lib/langs";
import { SAMPLES, SAMPLE_DECK_NAME } from "@/lib/sample-decks";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// POST { lang }: add the 5-card starter deck for a language (safe to call twice).
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const lang = body?.lang;
  if (!isLangCode(lang)) return NextResponse.json({ error: "Unknown language" }, { status: 400 });

  const deck = await prisma.deck.upsert({
    where: { user_name_lang: { userId: user.id, name: SAMPLE_DECK_NAME, lang } },
    update: {},
    create: { userId: user.id, name: SAMPLE_DECK_NAME, lang, description: "Sample cards to try the app" },
  });
  for (const s of SAMPLES[lang]) {
    await prisma.card.upsert({
      where: { user_lang_front_deck: { userId: user.id, lang, front: s.front, deckId: deck.id } },
      update: {},
      create: { ...s, userId: user.id, lang, deckId: deck.id, tags: JSON.stringify(["sample"]) },
    });
  }
  return NextResponse.json({ ok: true, deckId: deck.id }, { status: 201 });
}

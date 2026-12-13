import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { z } from "zod";

const schema = z.object({
  deckId: z.string().min(1),
  lang: z.enum(["es", "ar", "hi", "zh", "fr"]),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const json = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(json);
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const { deckId, lang } = parsed.data;
  const deck = await prisma.deck.findFirst({
    where: { id: deckId, userId: user.id },
    select: { id: true },
  });
  if (!deck) {
    return NextResponse.json({ error: "Deck not found" }, { status: 404 });
  }

  await prisma.$transaction([
    prisma.deck.update({ where: { id: deckId }, data: { lang } }),
    prisma.card.updateMany({
      where: { deckId, userId: user.id },
      data: { lang },
    }),
  ]);
  return NextResponse.json({ ok: true });
}

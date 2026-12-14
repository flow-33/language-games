import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { folderPaths } from "@/lib/sharing";
import { syncLinkedDecks } from "@/lib/linked-decks";
import CardsTable from "@/components/CardsTable";
import { DeckFilter } from "@/components/DeckFilter";
import { CardsClient } from "./CardsClient";
import { MotionCard } from "@/components/MotionPrimitives";

const LANGS: Record<string, string> = {
  es: "Spanish",
  ar: "Arabic",
  hi: "Hindi",
  zh: "Chinese",
  fr: "French",
};

export default async function CardsPage({
  searchParams,
}: {
  searchParams?: { lang?: string; deckId?: string };
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/cards");

  await syncLinkedDecks(user);
  const lang = searchParams?.lang;
  const deckIdParam = searchParams?.deckId;
  const deckIds = deckIdParam ? deckIdParam.split(",").filter(Boolean) : [];

  const decksRaw = await prisma.deck.findMany({
    where: { userId: user.id, ...(lang ? { lang } : {}) },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      lang: true,
      folderId: true,
      _count: { select: { cards: true } },
    },
  });

  const folderRows = await prisma.folder.findMany({
    where: { userId: user.id, ...(lang ? { lang } : {}) },
    select: { id: true, name: true, parentId: true },
  });
  const paths = folderPaths(folderRows);

  const decks = decksRaw.map((d) => ({
    id: d.id,
    name: d.name,
    lang: d.lang,
    folderPath: d.folderId ? paths.get(d.folderId) ?? null : null,
    cardCount: d._count.cards,
  }));

  const where: any = { userId: user.id };
  if (lang) where.lang = lang;
  // Ignore deck filters that belong to another language (e.g. after switching language).
  const validDeckIds = deckIds.filter((id) => decks.some((d) => d.id === id));
  if (validDeckIds.length > 0) where.deckId = { in: validDeckIds };

  const cards = await prisma.card.findMany({
    where,
    orderBy: { createdAt: "desc" },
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
      pos: true,
      pronunciation: true,
    },
  });

  const formattedCards = cards.map((c) => ({
    ...c,
    due: c.due.toISOString(),
  }));

  return (
    <CardsClient decks={decks} lang={lang}>
      <MotionCard className="rounded-2xl bg-white/90 p-3.5 shadow-sm ring-1 ring-slate-100 flex flex-wrap items-center justify-between gap-3">
        <DeckFilter decks={decks} lang={lang} />
        {cards.length === 0 && lang && (
          <div className="text-sm text-slate-500">
            No cards found for {LANGS[lang] ?? lang}.
          </div>
        )}
      </MotionCard>

      <CardsTable
        initialCards={formattedCards}
        decks={decks.map((d) => ({ id: d.id, name: d.name }))}
      />
    </CardsClient>
  );
}

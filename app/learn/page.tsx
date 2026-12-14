import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { folderPaths } from "@/lib/sharing";
import { syncLinkedDecks } from "@/lib/linked-decks";
import { LearnClient } from "@/components/learn/LearnClient";

export const dynamic = "force-dynamic";

export default async function LearnPage({
  searchParams,
}: {
  searchParams?: { lang?: string; deckId?: string; mode?: string };
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/learn");

  await syncLinkedDecks(user);
  const lang = searchParams?.lang;
  const deckIdParam = searchParams?.deckId;
  const deckIds = deckIdParam ? deckIdParam.split(",").filter(Boolean) : [];
  const rawMode = searchParams?.mode;
  const initialMode =
    rawMode === "match" || rawMode === "triage" ? rawMode : "batch";

  const decksRaw = await prisma.deck.findMany({
    where: { userId: user.id, ...(lang ? { lang } : {}) },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      lang: true,
      folderId: true,
      _count: {
        select: {
          cards: {
            where: { suspended: false },
          },
        },
      },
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

  const where: any = { userId: user.id, suspended: false };
  if (lang) where.lang = lang;
  // Ignore deck filters that belong to another language (e.g. after switching language).
  const validDeckIds = deckIds.filter((id) => decks.some((d) => d.id === id));
  if (validDeckIds.length > 0) where.deckId = { in: validDeckIds };

  const cardsRaw = await prisma.card.findMany({
    where,
    orderBy: [{ mastery: "asc" }, { repCount: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      lang: true,
      front: true,
      back: true,
      deckId: true,
      mastery: true,
      repCount: true,
      deck: { select: { name: true } },
    },
  });

  const cards = cardsRaw.map((c) => ({
    id: c.id,
    lang: c.lang,
    front: c.front,
    back: c.back,
    deckId: c.deckId,
    deckName: c.deck?.name ?? null,
    mastery: c.mastery ?? 0,
    repCount: c.repCount ?? 0,
  }));

  return (
    <LearnClient
      cards={cards}
      decks={decks}
      lang={lang}
      initialMode={initialMode}
    />
  );
}

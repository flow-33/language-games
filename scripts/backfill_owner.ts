import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const OWNER_EMAIL: string = (() => {
  const v = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!v) {
    throw new Error("OWNER_EMAIL environment variable is required");
  }
  return v;
})();

async function main() {
  const owner = await prisma.user.upsert({
    where: { email: OWNER_EMAIL },
    update: {},
    create: {
      email: OWNER_EMAIL,
      name: "Flow",
      passwordHash: null,
    },
  });

  const [srcRes, deckRes, cardRes, testRes] = await prisma.$transaction([
    prisma.source.updateMany({
      where: { userId: null },
      data: { userId: owner.id },
    }),
    prisma.deck.updateMany({
      where: { userId: null },
      data: { userId: owner.id },
    }),
    prisma.card.updateMany({
      where: { userId: null },
      data: { userId: owner.id },
    }),
    prisma.testHistory.updateMany({
      where: { userId: null },
      data: { userId: owner.id },
    }),
  ]);

  const [totalDecks, totalCards, totalReviews, totalTests] = await Promise.all([
    prisma.deck.count({ where: { userId: owner.id } }),
    prisma.card.count({ where: { userId: owner.id } }),
    prisma.reviewHistory.count(),
    prisma.testHistory.count({ where: { userId: owner.id } }),
  ]);

  const [nullDecks, nullCards, nullSources, nullTests] = await Promise.all([
    prisma.deck.count({ where: { userId: null } }),
    prisma.card.count({ where: { userId: null } }),
    prisma.source.count({ where: { userId: null } }),
    prisma.testHistory.count({ where: { userId: null } }),
  ]);

  console.log("Owner:", {
    id: owner.id,
    email: owner.email,
    hasPassword: Boolean(owner.passwordHash),
  });
  console.log("Backfilled rows:", {
    sources: srcRes.count,
    decks: deckRes.count,
    cards: cardRes.count,
    testHistory: testRes.count,
  });
  console.log("Owner totals:", {
    totalDecks,
    totalCards,
    totalReviews,
    totalTests,
  });
  console.log("Remaining null-userId rows:", {
    nullDecks,
    nullCards,
    nullSources,
    nullTests,
  });

  if (nullDecks + nullCards + nullSources + nullTests > 0) {
    throw new Error("Some rows still have userId = null!");
  }
}

main()
  .catch((err) => {
    console.error("Backfill error:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

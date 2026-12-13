import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const DEFAULT_EXPORT_PATH = path.join(
  process.cwd(),
  "prisma",
  "backups",
  "owner_export.json"
);

async function exportFromSqlite(outPath: string) {
  const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!ownerEmail) {
    throw new Error("OWNER_EMAIL environment variable is required for --export");
  }
  const owner = await prisma.user.findUnique({
    where: { email: ownerEmail },
  });
  if (!owner) {
    throw new Error(`Owner ${ownerEmail} not found in local database.`);
  }

  const [sources, decks, cards, reviews, tests, synonyms] = await Promise.all([
    prisma.source.findMany({ where: { userId: owner.id } }),
    prisma.deck.findMany({ where: { userId: owner.id } }),
    prisma.card.findMany({ where: { userId: owner.id } }),
    prisma.reviewHistory.findMany({
      where: { card: { userId: owner.id } },
    }),
    prisma.testHistory.findMany({ where: { userId: owner.id } }),
    prisma.synonymCache.findMany(),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    owner: {
      id: owner.id,
      email: owner.email,
      name: owner.name,
      passwordHash: owner.passwordHash,
      ttsPreference: owner.ttsPreference,
      azureRegion: owner.azureRegion,
    },
    sources,
    decks,
    cards,
    reviews,
    tests,
    synonyms,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
  console.log(`Exported to ${outPath}:`, {
    sources: sources.length,
    decks: decks.length,
    cards: cards.length,
    reviews: reviews.length,
    tests: tests.length,
    synonyms: synonyms.length,
  });
}

async function importToTarget(inPath: string) {
  const rawText =
    inPath === "-"
      ? fs.readFileSync(0, "utf8")
      : (() => {
          if (!fs.existsSync(inPath)) {
            throw new Error(`Export file not found: ${inPath}`);
          }
          return fs.readFileSync(inPath, "utf8");
        })();
  const raw = JSON.parse(rawText);

  const owner = await prisma.user.upsert({
    where: { email: raw.owner.email },
    update: {},
    create: {
      id: raw.owner.id,
      email: raw.owner.email,
      name: raw.owner.name,
      passwordHash: raw.owner.passwordHash ?? null,
      ttsPreference: raw.owner.ttsPreference ?? null,
      azureRegion: raw.owner.azureRegion ?? null,
    },
  });

  for (const s of raw.sources || []) {
    await prisma.source.upsert({
      where: { id: s.id },
      update: {},
      create: {
        id: s.id,
        userId: owner.id,
        kind: s.kind,
        ref: s.ref,
        createdAt: new Date(s.createdAt),
      },
    });
  }

  for (const d of raw.decks || []) {
    await prisma.deck.upsert({
      where: { id: d.id },
      update: {},
      create: {
        id: d.id,
        userId: owner.id,
        name: d.name,
        lang: d.lang,
        description: d.description,
        createdAt: new Date(d.createdAt),
      },
    });
  }

  for (const c of raw.cards || []) {
    await prisma.card.upsert({
      where: { id: c.id },
      update: {},
      create: {
        id: c.id,
        userId: owner.id,
        lang: c.lang,
        front: c.front,
        back: c.back,
        pos: c.pos,
        example: c.example,
        tags: c.tags,
        sourceId: c.sourceId,
        deckId: c.deckId,
        ease: c.ease,
        interval: c.interval,
        repCount: c.repCount,
        due: new Date(c.due),
        suspended: c.suspended,
        mastery: c.mastery,
        perfectFrontToBack: c.perfectFrontToBack,
        perfectBackToFront: c.perfectBackToFront,
        createdAt: new Date(c.createdAt),
        updatedAt: new Date(c.updatedAt),
      },
    });
  }

  for (const r of raw.reviews || []) {
    await prisma.reviewHistory.upsert({
      where: { id: r.id },
      update: {},
      create: {
        id: r.id,
        cardId: r.cardId,
        attemptNumber: r.attemptNumber,
        grade: r.grade,
        type: r.type,
        direction: r.direction,
        oldEase: r.oldEase,
        oldInterval: r.oldInterval,
        oldRepCount: r.oldRepCount,
        masteryBefore: r.masteryBefore,
        newEase: r.newEase,
        newInterval: r.newInterval,
        newRepCount: r.newRepCount,
        masteryAfter: r.masteryAfter,
        reviewedAt: new Date(r.reviewedAt),
      },
    });
  }

  for (const t of raw.tests || []) {
    await prisma.testHistory.upsert({
      where: { id: t.id },
      update: {},
      create: {
        id: t.id,
        userId: owner.id,
        testType: t.testType,
        lang: t.lang,
        deckIds: t.deckIds,
        question: t.question,
        correctAnswer: t.correctAnswer,
        userAnswer: t.userAnswer,
        isCorrect: t.isCorrect,
        mode: t.mode,
        metadata: t.metadata,
        takenAt: new Date(t.takenAt),
      },
    });
  }

  for (const syn of raw.synonyms || []) {
    await prisma.synonymCache.upsert({
      where: { id: syn.id },
      update: {},
      create: {
        id: syn.id,
        lang: syn.lang,
        word1: syn.word1,
        word2: syn.word2,
        approved: syn.approved,
        source: syn.source,
        createdAt: new Date(syn.createdAt),
      },
    });
  }

  console.log(`Imported owner data for ${owner.email}.`);
}

async function main() {
  const mode = process.argv[2];
  const filePath = process.argv[3] || DEFAULT_EXPORT_PATH;
  if (mode === "--export") {
    await exportFromSqlite(filePath);
  } else if (mode === "--import") {
    await importToTarget(filePath);
  } else {
    throw new Error(
      "Usage: tsx scripts/migrate_sqlite_to_postgres.ts <--export|--import> [path]"
    );
  }
}

main()
  .catch((err) => {
    console.error("Migration failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

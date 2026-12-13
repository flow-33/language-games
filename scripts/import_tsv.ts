import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function parseTSV(raw: string) {
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [term, def] = l.split(/\t|,|;|::/);
      return { term: term?.trim(), def: def?.trim() };
    })
    .filter((x) => x.term && x.def);
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: import_tsv <file>");
  const raw = fs.readFileSync(path.resolve(file), "utf8");
  const pairs = parseTSV(raw);
  const src = await prisma.source.create({
    data: { kind: "tsv", ref: file },
  });
  for (const { term, def } of pairs) {
    await prisma.card.create({
      data: {
        lang: "es",
        front: term!,
        back: def!,
        tags: JSON.stringify([]),
        sourceId: src.id,
      },
    });
  }
  console.log(`Imported ${pairs.length} cards from ${file}`);
}

main().finally(() => prisma.$disconnect());
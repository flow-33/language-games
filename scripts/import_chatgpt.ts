import fs from "fs";
import { franc } from "franc";
import { PrismaClient } from "@prisma/client";
import _ from "lodash";

const prisma = new PrismaClient();

// Split large text into candidate phrases for language detection.
function extractCandidates(text: string) {
  return text
    .split(/[\n\r\.\!?;:()\[\]«»"“”]+/g)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3 && s.length <= 80);
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: import_chatgpt <conversations.json>");
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const allTexts: string[] = [];
  for (const convo of data?.conversations ?? data) {
    const mapping = convo.mapping ?? {};
    for (const key of Object.keys(mapping)) {
      const node = mapping[key];
      const parts = node?.message?.content?.parts;
      if (Array.isArray(parts)) allTexts.push(parts.join("\n"));
    }
  }
  const cands = _.uniq(extractCandidates(allTexts.join("\n")));
  const spanish = cands.filter((s) => franc(s, { minLength: 3 }) === "spa");
  const src = await prisma.source.create({ data: { kind: "chatgpt", ref: file } });
  let inserted = 0;
  for (const phrase of spanish) {
    await prisma.card.create({
      data: {
        lang: "es",
        front: phrase,
        back: "",
        tags: JSON.stringify(["from:chatgpt"]),
        sourceId: src.id,
      },
    });
    inserted++;
  }
  console.log(`Inserted ${inserted} Spanish candidates from ChatGPT export`);
}

main().finally(() => prisma.$disconnect());
import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const TASHKEEL_RE =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]/g;
const TATWEEL_RE = /\u0640/g;
const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    );
}

function parseHtmlTableRows(html: string): string[][] {
  const rows: string[][] = [];
  const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;
  while ((trMatch = trRe.exec(html)) !== null) {
    const rowHtml = trMatch[1];
    const cells: string[] = [];
    const tdRe = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let tdMatch: RegExpExecArray | null;
    while ((tdMatch = tdRe.exec(rowHtml)) !== null) {
      const withNewlines = tdMatch[1].replace(/<br\s*\/?>/gi, "\n");
      const noTags = withNewlines.replace(/<[^>]*>/g, "");
      const decoded = decodeHtmlEntities(noTags).trim();
      cells.push(decoded);
    }
    if (cells.length > 0) {
      rows.push(cells);
    }
  }
  return rows;
}

export function normalizeArabic(s: string): string {
  if (!s) return "";
  return s
    .replace(TASHKEEL_RE, "")
    .replace(TATWEEL_RE, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ئ/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/[^\p{L}\p{N}\u0600-\u06FF\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function getVerbFirstPersonCandidates(ar: string): string[] {
  const norm = normalizeArabic(ar);
  if (!norm || norm.includes(" ")) return [];
  const candidates: string[] = [];
  if (norm.startsWith("بي") && norm.length >= 4) {
    candidates.push("ا" + norm.slice(2));
  } else if (norm.startsWith("ي") && norm.length >= 4) {
    candidates.push("ا" + norm.slice(1));
  }
  return candidates;
}

function isVerbGloss(en: string): boolean {
  const lower = en.trim().toLowerCase();
  return (
    lower.startsWith("to ") ||
    lower.startsWith("he/it ") ||
    lower.startsWith("he ") ||
    lower.startsWith("i ")
  );
}

interface ExtractedCard {
  rowNum: string;
  section: string;
  front: string;
  back: string;
}

interface SeriesConfig {
  filename: string;
  deckName: string;
}

const SERIES_TO_IMPORT: SeriesConfig[] = [
  { filename: "3- Dining.html", deckName: "B1- Dining" },
  { filename: "4- Time Management.html", deckName: "B1- Time Management" },
  { filename: "5- Storytelling.html", deckName: "B1- Storytelling" },
  { filename: "6- Comparisons.html", deckName: "B1- Comparisons" },
  { filename: "7-Expressions.html", deckName: "B1- Expressions" },
];

function extractVocabFromSheet(
  filename: string,
  html: string
): {
  cards: ExtractedCard[];
  inSheetDuplicates: Array<{ rowNum: string; front: string; back: string }>;
} {
  const rows = parseHtmlTableRows(html);
  const cards: ExtractedCard[] = [];
  const inSheetDuplicates: Array<{
    rowNum: string;
    front: string;
    back: string;
  }> = [];
  const seenKeys = new Set<string>();
  const seenExactFront = new Set<string>();

  let section = "header";

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = row[0] ?? String(i);
    const c3 = (row[3] ?? "").trim();
    const c5 = (row[5] ?? "").trim();

    if (c3 === "المفردات" || c5 === "Vocabulary") {
      section = "vocab";
      continue;
    }
    if (c3 === "التدربات" || c5 === "Exercises") {
      section = "exercises";
      continue;
    }
    if (c3 === "المواقف والمحادثات" || c5 === "Situational Dialogues") {
      section = "dialogues";
      continue;
    }
    if (c5.includes("Conversation with Laura") || c3 === "كلام مع لورا") {
      section = "laura";
      continue;
    }

    if (section !== "vocab" && section !== "laura") {
      continue;
    }

    const candidates: ExtractedCard[] = [];

    // Special multi-line cell in 6- Comparisons.html (skipped in 7-Expressions.html as a copy-paste duplicate)
    if (section === "laura" && c3.includes("\n") && c5.includes("\n")) {
      if (filename === "7-Expressions.html") {
        continue;
      }
      const arLines = c3
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      const enLines = c5
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      const count = Math.min(arLines.length, enLines.length);
      for (let k = 0; k < count; k++) {
        if (ARABIC_CHAR_RE.test(arLines[k]) && enLines[k]) {
          candidates.push({
            rowNum,
            section: "laura_multiline",
            front: arLines[k],
            back: enLines[k],
          });
        }
      }
    } else if (!c3 && c5 && ARABIC_CHAR_RE.test(c5) && c5.includes("-")) {
      // 5- Storytelling.html Finding Nemo inline rows ("Arabic - English")
      const dashIdx = c5.indexOf("-");
      const left = c5.slice(0, dashIdx).trim();
      const right = c5.slice(dashIdx + 1).trim();
      if (ARABIC_CHAR_RE.test(left) && right) {
        candidates.push({
          rowNum,
          section: "nemo_inline",
          front: left,
          back: right,
        });
      }
    } else if (c3 && c5 && ARABIC_CHAR_RE.test(c3)) {
      if (/^\d+\.\s/.test(c3)) {
        continue;
      }
      const cleanedEn = c5.replace(/^-\s*/, "").trim();
      if (cleanedEn) {
        candidates.push({
          rowNum,
          section,
          front: c3,
          back: cleanedEn,
        });
      }
    }

    for (const cand of candidates) {
      const norm = normalizeArabic(cand.front);
      if (!norm) continue;
      // Preserve distinct ellipsis sense (e.g. "شوية...  كدة" vs "شوية كدة")
      const dedupKey = norm + (cand.front.includes("...") ? "|ellipsis" : "");
      if (seenKeys.has(dedupKey) || seenExactFront.has(cand.front)) {
        inSheetDuplicates.push({
          rowNum: cand.rowNum,
          front: cand.front,
          back: cand.back,
        });
        continue;
      }
      seenKeys.add(dedupKey);
      seenExactFront.add(cand.front);
      cards.push(cand);
    }
  }

  return { cards, inSheetDuplicates };
}

interface ExistingRef {
  deckName: string;
  front: string;
  back: string;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const baseDir = path.join(process.cwd(), "B1 Egyptian Arabic");

  if (!fs.existsSync(baseDir)) {
    throw new Error(`Directory not found: ${baseDir}`);
  }

  const existingCards = await prisma.card.findMany({
    where: { lang: "ar" },
    include: { deck: { select: { name: true } } },
  });

  const preExistingExact = new Map<string, ExistingRef>();
  const existingAdjTokens = new Map<string, ExistingRef>();
  const existingFirstPersonVerbs = new Map<string, ExistingRef>();

  const verbDeckNames = new Set([
    "Present Verbs",
    "Action Verbs",
    "Unmarked Present",
    "The Unconscious Mind",
    "Sustainable Travel",
  ]);

  for (const c of existingCards) {
    const deckName = c.deck?.name ?? "(no deck)";
    const ref: ExistingRef = { deckName, front: c.front, back: c.back };
    const norm = normalizeArabic(c.front);
    if (norm && !preExistingExact.has(norm)) {
      preExistingExact.set(norm, ref);
    }

    if (
      (deckName === "Adjectives" || deckName === "Emotions") &&
      (c.front.includes("/") || c.front.includes("("))
    ) {
      const parts = c.front.split(/[/()]/);
      for (const p of parts) {
        const np = normalizeArabic(p);
        if (np.length >= 3 && !existingAdjTokens.has(np)) {
          existingAdjTokens.set(np, ref);
        }
      }
    }

    if (verbDeckNames.has(deckName) && norm.startsWith("ا")) {
      if (!existingFirstPersonVerbs.has(norm)) {
        existingFirstPersonVerbs.set(norm, ref);
      }
    }
  }

  // Track items imported earlier in this run to avoid cross-series duplication
  const importedThisRun = new Map<string, ExistingRef>();

  console.log(
    `\nMode: ${dryRun ? "DRY RUN (no DB writes)" : "LIVE IMPORT"} | Existing Arabic cards in DB: ${existingCards.length}\n`
  );

  let grandTotalExtracted = 0;
  let grandTotalImported = 0;
  let grandTotalSkippedExisting = 0;
  let grandTotalSkippedCrossSeries = 0;

  for (const series of SERIES_TO_IMPORT) {
    const filePath = path.join(baseDir, series.filename);
    const html = fs.readFileSync(filePath, "utf8");
    const { cards, inSheetDuplicates } = extractVocabFromSheet(
      series.filename,
      html
    );

    const toImport: ExtractedCard[] = [];
    const skippedExisting: Array<{
      card: ExtractedCard;
      reason: string;
      match: ExistingRef;
    }> = [];
    const skippedCrossSeries: Array<{
      card: ExtractedCard;
      match: ExistingRef;
    }> = [];
    const verbOverlaps: Array<{
      card: ExtractedCard;
      match: ExistingRef;
    }> = [];

    for (const card of cards) {
      const norm = normalizeArabic(card.front);
      const runKey = norm + (card.front.includes("...") ? "|ellipsis" : "");

      const exactHit = preExistingExact.get(norm);
      if (exactHit) {
        skippedExisting.push({
          card,
          reason: "exact/tashkeel-normalized",
          match: exactHit,
        });
        continue;
      }

      if (!card.front.includes(" ")) {
        const adjHit = existingAdjTokens.get(norm);
        if (adjHit) {
          skippedExisting.push({
            card,
            reason: "adjective-variant",
            match: adjHit,
          });
          continue;
        }
      }

      const crossHit = importedThisRun.get(runKey);
      if (crossHit) {
        skippedCrossSeries.push({ card, match: crossHit });
        continue;
      }

      // Report 1st-person verb overlaps (still imported in 3rd-person B1 form)
      if (isVerbGloss(card.back)) {
        for (const cand of getVerbFirstPersonCandidates(card.front)) {
          const vHit = existingFirstPersonVerbs.get(cand);
          if (vHit) {
            verbOverlaps.push({ card, match: vHit });
            break;
          }
        }
      }

      importedThisRun.set(runKey, {
        deckName: series.deckName,
        front: card.front,
        back: card.back,
      });
      toImport.push(card);
    }

    grandTotalExtracted += cards.length;
    grandTotalImported += toImport.length;
    grandTotalSkippedExisting += skippedExisting.length;
    grandTotalSkippedCrossSeries += skippedCrossSeries.length;

    console.log(`=== ${series.filename} -> "${series.deckName}" ===`);
    console.log(
      `  Extracted unique: ${cards.length} | In-sheet dups skipped: ${inSheetDuplicates.length}`
    );
    console.log(
      `  Already in DB (skipped): ${skippedExisting.length} | Cross-series dups (skipped): ${skippedCrossSeries.length}`
    );
    console.log(
      `  1st-person verb overlap (kept as 3rd-person B1 form): ${verbOverlaps.length}`
    );
    console.log(`  TO IMPORT: ${toImport.length}`);

    if (skippedExisting.length > 0) {
      console.log("  Skipped (already in DB):");
      for (const s of skippedExisting) {
        console.log(
          `    [${s.reason}] ${s.card.front} (${s.card.back})  <->  [${s.match.deckName}] ${s.match.front} (${s.match.back})`
        );
      }
    }
    if (skippedCrossSeries.length > 0) {
      console.log("  Skipped (imported in earlier B1 series):");
      for (const s of skippedCrossSeries) {
        console.log(
          `    ${s.card.front} (${s.card.back})  <->  [${s.match.deckName}] ${s.match.front}`
        );
      }
    }
    if (verbOverlaps.length > 0) {
      console.log("  1st-person verb overlaps (imported as 3rd-person):");
      for (const v of verbOverlaps) {
        console.log(
          `    ${v.card.front} (${v.card.back})  ~  [${v.match.deckName}] ${v.match.front} (${v.match.back})`
        );
      }
    }
    console.log("  Sample to import (first 5 & last 3):");
    for (const c of toImport.slice(0, 5)) {
      console.log(`    + [R${c.rowNum}] ${c.front} => ${c.back}`);
    }
    if (toImport.length > 8) {
      console.log("    ...");
    }
    for (const c of toImport.slice(-3)) {
      if (!toImport.slice(0, 5).includes(c)) {
        console.log(`    + [R${c.rowNum}] ${c.front} => ${c.back}`);
      }
    }
    console.log("");

    if (!dryRun && toImport.length > 0) {
      const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
      if (!ownerEmail) {
        throw new Error("OWNER_EMAIL environment variable is required for non-dry-run imports");
      }
      const owner = await prisma.user.findUnique({
        where: { email: ownerEmail },
      });
      if (!owner) {
        throw new Error(`Owner user ${ownerEmail} not found`);
      }

      const source = await prisma.source.create({
        data: {
          userId: owner.id,
          kind: "html_import",
          ref: `B1 Egyptian Arabic/${series.filename}`,
        },
      });

      const deck = await prisma.deck.upsert({
        where: {
          user_name_lang: {
            userId: owner.id,
            name: series.deckName,
            lang: "ar",
          },
        },
        update: {},
        create: {
          userId: owner.id,
          name: series.deckName,
          lang: "ar",
          description: `Imported from B1 Egyptian Arabic/${series.filename}`,
        },
      });

      let createdCount = 0;
      for (const card of toImport) {
        const existingInDeck = await prisma.card.findUnique({
          where: {
            user_lang_front_deck: {
              userId: owner.id,
              lang: "ar",
              front: card.front,
              deckId: deck.id,
            },
          },
        });
        if (!existingInDeck) {
          await prisma.card.create({
            data: {
              userId: owner.id,
              lang: "ar",
              front: card.front,
              back: card.back,
              tags: JSON.stringify([]),
              deckId: deck.id,
              sourceId: source.id,
            },
          });
          createdCount++;
        }
      }
      console.log(`  ✅ Inserted ${createdCount} cards into "${series.deckName}"\n`);
    }
  }

  console.log("=== SUMMARY ===");
  console.log(`Total unique extracted across 5 series: ${grandTotalExtracted}`);
  console.log(`Skipped (already in DB): ${grandTotalSkippedExisting}`);
  console.log(`Skipped (cross-series dups): ${grandTotalSkippedCrossSeries}`);
  console.log(
    `${dryRun ? "Would import" : "Imported"}: ${grandTotalImported}`
  );
}

main()
  .catch((err) => {
    console.error("Import failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

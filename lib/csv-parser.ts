/**
 * Parses raw CSV or TSV text handling quoted fields, multiline entries, and variable columns.
 */
export function parseCSVorTSV(rawText: string): string[][] {
  const lines: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let insideQuotes = false;

  // Normalize newlines
  const text = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // Auto-detect delimiter if first non-empty line has tabs vs commas
  const firstLine = text.split("\n").find((l) => l.trim().length > 0) || "";
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = tabCount >= commaCount && tabCount > 0 ? "\t" : ",";

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (insideQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          // Escaped quote
          currentCell += '"';
          i++;
        } else {
          // End quote
          insideQuotes = false;
        }
      } else {
        currentCell += char;
      }
    } else {
      if (char === '"') {
        insideQuotes = true;
      } else if (char === delimiter) {
        currentRow.push(currentCell.trim());
        currentCell = "";
      } else if (char === "\n") {
        currentRow.push(currentCell.trim());
        if (currentRow.some((cell) => cell.length > 0)) {
          lines.push(currentRow);
        }
        currentRow = [];
        currentCell = "";
      } else {
        currentCell += char;
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      lines.push(currentRow);
    }
  }

  return lines;
}

export interface ParsedCard {
  front: string;
  back: string;
  selected: boolean;
}

/**
 * Extracts vocabulary flashcards from parsed grid rows.
 * Features smart section detection (starts at Vocab, stops at Exercises/Dialogues)
 * and column auto-mapping (detects Arabic vs English columns).
 */
export function extractVocabCards(
  rows: string[][],
  mode: "vocab_only" | "all" = "vocab_only"
): ParsedCard[] {
  if (rows.length === 0) return [];

  let startIndex = 0;
  let endIndex = rows.length;

  if (mode === "vocab_only") {
    // Look for Vocabulary header row where cell is exactly "vocabulary" or "المفردات"
    const vocabHeaderIdx = rows.findIndex((row) =>
      row.some((cell) => {
        const c = cell.trim().toLowerCase();
        return c === "vocabulary" || c === "المفردات";
      })
    );

    if (vocabHeaderIdx !== -1) {
      startIndex = vocabHeaderIdx;
    }

    // Look for non-vocab section header (Exercises, Dialogues, Drills, Script) AFTER vocab header
    for (let i = startIndex + 1; i < rows.length; i++) {
      const isEndSection = rows[i].some((cell) => {
        const c = cell.trim().toLowerCase();
        return (
          c === "exercises" ||
          c === "التدربات" ||
          c === "situational dialogues" ||
          c === "المواقف والمحادثات" ||
          c === "conversations" ||
          c === "drills" ||
          c === "substitution exercises" ||
          c.includes("comedy script")
        );
      });

      if (isEndSection) {
        endIndex = i;
        break;
      }
    }
  }

  const cards: ParsedCard[] = [];

  for (let i = startIndex; i < endIndex; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;

    const rowText = row.join(" ");

    // Skip section header rows or legend rows
    if (
      rowText.includes("■") ||
      rowText.toLowerCase().includes("learning goals") ||
      rowText.toLowerCase().includes("week 2: maintenance") ||
      rowText.includes("أهداف التعَلُم") ||
      rowText.includes("الأنشطة")
    ) {
      continue;
    }

    let front = "";
    let back = "";

    // 2-column input (standard TSV/CSV format: term [tab/comma] definition)
    if (row.length === 2) {
      front = row[0];
      back = row[1];
    } else {
      // Multi-column Google Sheet format:
      // Prefer row[2] and row[4] for Google Sheet standard layout (Col C = Arabic, Col E = English)
      if (row[2] && row[4]) {
        front = row[2];
        back = row[4];
      } else {
        // Fallback: Detect column containing Arabic characters vs English characters
        const arabicCol = row.find((c) => /[\u0600-\u06FF]/.test(c) && c !== "المفردات");
        const englishCol = row.find((c) => /[a-zA-Z]/.test(c) && c.toLowerCase() !== "vocabulary");
        if (arabicCol && englishCol && arabicCol !== englishCol) {
          front = arabicCol;
          back = englishCol;
        }
      }
    }

    // Clean up text
    front = front.replace(/^"|"$/g, "").trim();
    back = back.replace(/^"|"$/g, "").trim();

    // Ignore if front or back is section title like "المفردات" / "Vocabulary"
    if (
      !front ||
      !back ||
      front === "المفردات" ||
      back.toLowerCase() === "vocabulary" ||
      front === "الأنشطة" ||
      back.toLowerCase() === "activities" ||
      front === "التدربات" ||
      back.toLowerCase() === "exercises"
    ) {
      continue;
    }

    // Deduplicate cards in current import
    if (!cards.some((c) => c.front === front && c.back === back)) {
      cards.push({
        front,
        back,
        selected: true,
      });
    }
  }

  return cards;
}

// "LG-VOCAB v1": a plain-text vocabulary format that any AI can produce reliably and the app can parse.
//
//   #LG-VOCAB v1 lang=ar
//   #deck: Lesson 4 - At the market
//   TERM | TRANSLATION | TYPE | PRONUNCIATION | FORMS / NOTES | EXAMPLE | EXAMPLE TRANSLATION
//
// One entry per line, exactly 7 fields separated by "|". Empty fields are allowed (keep the pipes).

export const POS_TYPES = [
  "noun",
  "verb",
  "adjective",
  "adverb",
  "pronoun",
  "preposition",
  "conjunction",
  "number",
  "expression",
  "other",
] as const;
export type PosType = (typeof POS_TYPES)[number];

const POS_ALIASES: Record<string, PosType> = {
  n: "noun", noun: "noun", nouns: "noun", "proper noun": "noun", name: "noun",
  v: "verb", verb: "verb", verbs: "verb", "phrasal verb": "verb",
  adj: "adjective", adjective: "adjective", adjectives: "adjective",
  adv: "adverb", adverb: "adverb", adverbs: "adverb",
  pron: "pronoun", pronoun: "pronoun",
  prep: "preposition", preposition: "preposition", postposition: "preposition",
  conj: "conjunction", conjunction: "conjunction",
  num: "number", number: "number", numeral: "number",
  expr: "expression", expression: "expression", phrase: "expression", idiom: "expression",
  sentence: "expression", greeting: "expression", interjection: "expression", interj: "expression",
  "set phrase": "expression", collocation: "expression",
  other: "other", particle: "other", "measure word": "other", classifier: "other", article: "other",
};

export function normalizePos(raw: string | null | undefined): PosType | null {
  if (!raw) return null;
  const key = raw.toLowerCase().replace(/[.()[\]]/g, "").trim();
  if (!key) return null;
  return POS_ALIASES[key] ?? (POS_TYPES as readonly string[]).find((t) => key.startsWith(t)) as PosType ?? "other";
}

export type VocabEntry = {
  front: string;
  back: string;
  pos: PosType | null;
  pronunciation: string | null;
  notes: string | null;
  example: string | null;
  exampleTranslation: string | null;
  selected: boolean;
};

export type VocabParseResult = {
  entries: VocabEntry[];
  deckName: string | null;
  lang: string | null;
  skipped: { line: number; text: string; reason: string }[];
  isVocabFormat: boolean;
};

const HEADER_RE = /^\s*\|?\s*term\s*\|\s*translation/i;
const SEPARATOR_RE = /^\s*\|?\s*:?-{2,}/;

export function parseVocabText(raw: string): VocabParseResult {
  const result: VocabParseResult = { entries: [], deckName: null, lang: null, skipped: [], isVocabFormat: false };
  const seen = new Set<string>();
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");

  lines.forEach((original, i) => {
    let line = original.trim();
    if (!line || line.startsWith("```")) return;

    if (line.startsWith("#")) {
      const meta = line.replace(/^#+\s*/, "");
      const header = meta.match(/^LG-VOCAB\s+v\d+(.*)$/i);
      if (header) {
        result.isVocabFormat = true;
        const lang = header[1].match(/lang\s*[=:]\s*([a-z]{2})/i);
        if (lang) result.lang = lang[1].toLowerCase();
        return;
      }
      const deck = meta.match(/^deck\s*[:=]\s*(.+)$/i);
      if (deck) result.deckName = deck[1].trim().slice(0, 120);
      return;
    }
    if (HEADER_RE.test(line) || SEPARATOR_RE.test(line)) return;
    if (!line.includes("|")) {
      result.skipped.push({ line: i + 1, text: original, reason: "no | separators" });
      return;
    }

    // Allow markdown-table style leading/trailing pipes and list bullets.
    line = line.replace(/^[-*•]\s+/, "").replace(/^\|/, "").replace(/\|$/, "");
    const parts = line.split("|").map((p) => p.trim());
    const [front, back, pos, pronunciation, notes, example, exampleTranslation] = parts;
    if (!front || !back) {
      result.skipped.push({ line: i + 1, text: original, reason: "missing term or translation" });
      return;
    }
    const key = `${front}\u0000${back}`.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    result.entries.push({
      front: front.slice(0, 300),
      back: back.slice(0, 300),
      pos: normalizePos(pos),
      pronunciation: pronunciation || null,
      notes: notes || null,
      example: example || null,
      exampleTranslation: exampleTranslation || null,
      selected: true,
    });
  });

  if (result.entries.length > 0 && !result.isVocabFormat) {
    // Lines with 3+ fields and a recognised type also count as the format.
    result.isVocabFormat = result.entries.some((e) => e.pos !== null);
  }
  return result;
}

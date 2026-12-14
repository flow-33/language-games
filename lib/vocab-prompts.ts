import { POS_TYPES } from "@/lib/vocab-format";

// Copy-paste prompts that make any AI (ChatGPT, Claude, Gemini…) turn arbitrary content
// into the LG-VOCAB v1 format that the "From AI" import tab parses.

type LangRules = {
  name: string;
  termRules: string[];
  pronunciation: string;
  forms: string[];
  exampleLine: string[];
};

const RULES: Record<string, LangRules> = {
  ar: {
    name: "Egyptian Arabic (Masri, colloquial Cairene)",
    termRules: [
      "Write every term and example in EGYPTIAN COLLOQUIAL ARABIC (Masri) in Arabic script, never Modern Standard Arabic (Fusha). If the source uses MSA, give the Egyptian equivalent and put the MSA form in FORMS / NOTES as \"MSA: …\".",
      "Add tashkeel (vowel marks) only where it changes meaning or pronunciation (e.g. عَلِّم vs عِلْم). Otherwise leave it out.",
      "Verbs: TERM is the past tense, he-form (هو), e.g. كتب. Never the masdar.",
      "Nouns: TERM is the singular without ال unless the word is always used with it.",
      "Adjectives: TERM is the masculine singular.",
      "When a phrase changes for a man or a woman (e.g. ازيك / ازيِك), write one line per form and put \"to a man\" or \"to a woman\" in FORMS / NOTES.",
    ],
    pronunciation:
      "Latin transliteration as Egyptians type it, with doubled vowels for long vowels and 2/3/7/5 for ء/ع/ح/خ (e.g. \"ezzayak\", \"3ayez\", \"ma7sha\").",
    forms: [
      "noun: gender and plural, e.g. \"m.; pl. كتب (kotob)\"",
      "verb: present (he) and imperative, e.g. \"pres. يكتب (yiktib); imp. اكتب (iktib)\"",
      "adjective: feminine and plural, e.g. \"f. كبيرة; pl. كبار\"",
    ],
    exampleLine: [
      "كتاب | book | noun | ketaab | m.; pl. كتب (kotob) | الكتاب ده حلو قوي | This book is really good",
      "عايز | want (m.) | adjective | 3aayez | f. عايزة; pl. عايزين; used like a verb | أنا عايز قهوة | I want coffee",
      "ازيك | how are you? | expression | ezzayak | to a man; to a woman: ازيِك | ازيك يا أحمد؟ | How are you, Ahmed?",
    ],
  },
  es: {
    name: "Spanish",
    termRules: [
      "Nouns: include the definite article (el libro, la mano, el agua).",
      "Verbs: TERM is the infinitive; reflexive verbs keep -se (levantarse).",
      "Adjectives: TERM is the masculine singular.",
      "If the source is clearly Latin American or Spain-specific, keep its usage and note the region in FORMS / NOTES (e.g. \"Mexico\", \"Spain\").",
    ],
    pronunciation: "Leave empty unless the pronunciation is surprising; then give a simple English-style hint.",
    forms: [
      "noun: gender and irregular plural, e.g. \"f.; takes el in singular\"",
      "verb: irregularity or stem change and the yo-form, e.g. \"e>ie; yo quiero\" or \"irregular; yo tengo\"",
      "adjective: feminine form if it differs, e.g. \"f. bonita\"",
    ],
    exampleLine: [
      "el libro | book | noun |  | m. | Este libro es muy bueno. | This book is very good.",
      "querer | to want; to love | verb |  | e>ie; yo quiero | Quiero un café. | I want a coffee.",
      "¿qué tal? | how's it going? | expression |  | informal | Hola, ¿qué tal? | Hi, how's it going?",
    ],
  },
  fr: {
    name: "French",
    termRules: [
      "Nouns: include the definite article (le livre, la table). For l' or les, give the gender in FORMS / NOTES.",
      "Verbs: TERM is the infinitive; pronominal verbs start with se/s' (se lever).",
      "Adjectives: TERM is the masculine singular.",
    ],
    pronunciation: "Leave empty unless the pronunciation is surprising (silent letters, liaison); then give a simple hint.",
    forms: [
      "noun: gender and irregular plural, e.g. \"m.; pl. les yeux\"",
      "verb: auxiliary in passé composé and irregular present, e.g. \"avoir; irregular: je veux\" or \"être\"",
      "adjective: feminine form if it differs, e.g. \"f. belle; bel before a vowel\"",
    ],
    exampleLine: [
      "le livre | book | noun |  | m. | Ce livre est très bon. | This book is very good.",
      "vouloir | to want | verb |  | avoir; irregular: je veux | Je veux un café. | I want a coffee.",
      "ça marche | sounds good; OK | expression |  | informal | On se voit à 8h ? Ça marche. | See you at 8? Sounds good.",
    ],
  },
  hi: {
    name: "Hindi",
    termRules: [
      "Write terms and examples in Devanagari.",
      "Verbs: TERM is the infinitive ending in -ना (करना, जाना). Compound verbs stay whole (याद करना).",
      "Postpositions (में, से, को, के लिए) use TYPE preposition.",
    ],
    pronunciation: "Simple romanization with doubled vowels for long vowels, e.g. \"kitaab\", \"karnaa\".",
    forms: [
      "noun: gender and plural, e.g. \"f.; pl. किताबें\"",
      "verb: note if it takes ने in the past or is irregular, e.g. \"takes ने\"",
      "adjective: say if it changes (-आ/-ई/-ए) or is invariable, e.g. \"variable: अच्छी, अच्छे\"",
    ],
    exampleLine: [
      "किताब | book | noun | kitaab | f.; pl. किताबें | यह किताब बहुत अच्छी है। | This book is very good.",
      "चाहना | to want | verb | chaahnaa | takes ने in past | मैं चाय चाहता हूँ। | I want tea.",
      "कोई बात नहीं | no problem; never mind | expression | koi baat nahin |  | कोई बात नहीं, फिर मिलेंगे। | No problem, see you later.",
    ],
  },
  zh: {
    name: "Mandarin Chinese",
    termRules: [
      "Write terms and examples in Simplified characters. If the source uses Traditional, convert and put the Traditional form in FORMS / NOTES.",
      "Separable verbs (离合词) like 睡觉 stay whole; note \"separable\" in FORMS / NOTES.",
      "Measure words on their own use TYPE other with \"measure word\" in FORMS / NOTES.",
    ],
    pronunciation: "Pinyin with tone marks (not numbers), syllables of one word written together, e.g. \"shūběn\", \"xǐhuan\".",
    forms: [
      "noun: its measure word, e.g. \"MW 本 běn\"",
      "verb: \"separable\" when it is, or a common object/complement",
      "Traditional form when it differs, e.g. \"trad. 書\"",
    ],
    exampleLine: [
      "书 | book | noun | shū | MW 本 běn; trad. 書 | 这本书很好。 | This book is very good.",
      "喜欢 | to like | verb | xǐhuan |  | 我喜欢喝茶。 | I like drinking tea.",
      "没关系 | it doesn't matter; no problem | expression | méi guānxi | trad. 沒關係 | 对不起！没关系。 | Sorry! No problem.",
    ],
  },
};

export function vocabPrompt(lang: string): string {
  const r = RULES[lang] ?? RULES.es;
  return `You are helping me build flashcards for learning ${r.name}. My native language is English.

Read the CONTENT at the end (it can be a lesson, a transcript, a chat, notes, a text or a list) and extract every word and expression worth learning: vocabulary, useful phrases, idioms and greetings. Skip names of people and places unless they are cultural vocabulary. Merge duplicates.

OUTPUT FORMAT (follow it exactly; a program reads it):
- Output ONLY the block below. No introduction, no explanations, no markdown table, no bullets, no numbering, no code fences.
- Line 1: #LG-VOCAB v1 lang=${lang}
- Line 2: #deck: <a short title for this lesson, max 60 characters>
- Then ONE entry per line with EXACTLY 7 fields separated by " | " (6 pipes per line):
  TERM | TRANSLATION | TYPE | PRONUNCIATION | FORMS / NOTES | EXAMPLE | EXAMPLE TRANSLATION
- If a field is not relevant, leave it empty but keep the pipes.
- Never use the "|" character inside a field; use "/" or ";" instead.

FIELDS:
- TERM: the ${r.name} word or expression, as a learner should memorise it.
- TRANSLATION: concise English meaning (max 6 words). Separate different meanings with "; ".
- TYPE: exactly one of: ${POS_TYPES.join(", ")}. Use "expression" for any multi-word phrase, idiom, greeting or full sentence.
- PRONUNCIATION: ${r.pronunciation}
- FORMS / NOTES: short grammar notes, separated by "; ":
${r.forms.map((f) => `  - ${f}`).join("\n")}
  Also mark register when useful: formal, informal, slang, rude.
- EXAMPLE: one short, natural sentence in ${r.name} that uses the term (max 12 words). Prefer sentences from the CONTENT.
- EXAMPLE TRANSLATION: English translation of the example.

RULES FOR ${r.name.toUpperCase()}:
${r.termRules.map((t) => `- ${t}`).join("\n")}

EXAMPLE OUTPUT:
#LG-VOCAB v1 lang=${lang}
#deck: Example lesson
${r.exampleLine.join("\n")}

CONTENT:
<<<
[paste your content here]
>>>`;
}

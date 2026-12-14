// Five starter cards per language, used by the getting-started guide.
type Sample = {
  front: string;
  back: string;
  pos: string;
  pronunciation?: string;
  notes?: string;
  example: string;
  exampleTranslation: string;
};

export const SAMPLE_DECK_NAME = "Starter: 5 first words";

export const SAMPLES: Record<string, Sample[]> = {
  ar: [
    { front: "ازيك", back: "how are you? (to a man)", pos: "expression", pronunciation: "ezzayak", notes: "to a woman: ازيِك (ezzayek)", example: "ازيك يا أحمد؟", exampleTranslation: "How are you, Ahmed?" },
    { front: "شكرا", back: "thank you", pos: "expression", pronunciation: "shokran", example: "شكرا على القهوة", exampleTranslation: "Thanks for the coffee" },
    { front: "ميّة", back: "water", pos: "noun", pronunciation: "mayya", notes: "f.", example: "عايز ميّة من فضلك", exampleTranslation: "I want water, please" },
    { front: "عايز", back: "want (m.)", pos: "adjective", pronunciation: "3aayez", notes: "f. عايزة; pl. عايزين; used like a verb", example: "أنا عايز أروح", exampleTranslation: "I want to go" },
    { front: "كبير", back: "big; old (age)", pos: "adjective", pronunciation: "kebiir", notes: "f. كبيرة; pl. كبار", example: "البيت ده كبير", exampleTranslation: "This house is big" },
  ],
  es: [
    { front: "hola", back: "hello", pos: "expression", example: "Hola, ¿qué tal?", exampleTranslation: "Hi, how's it going?" },
    { front: "gracias", back: "thank you", pos: "expression", example: "Muchas gracias por todo.", exampleTranslation: "Thank you for everything." },
    { front: "el agua", back: "water", pos: "noun", notes: "f.; takes el in singular", example: "Quiero un vaso de agua.", exampleTranslation: "I want a glass of water." },
    { front: "querer", back: "to want; to love", pos: "verb", notes: "e>ie; yo quiero", example: "Quiero aprender español.", exampleTranslation: "I want to learn Spanish." },
    { front: "grande", back: "big", pos: "adjective", notes: "same for m. and f.; gran before a noun", example: "La casa es grande.", exampleTranslation: "The house is big." },
  ],
  fr: [
    { front: "bonjour", back: "hello; good morning", pos: "expression", example: "Bonjour, ça va ?", exampleTranslation: "Hello, how are you?" },
    { front: "merci", back: "thank you", pos: "expression", example: "Merci beaucoup !", exampleTranslation: "Thank you very much!" },
    { front: "l'eau", back: "water", pos: "noun", notes: "f.", example: "Je voudrais de l'eau, s'il vous plaît.", exampleTranslation: "I'd like some water, please." },
    { front: "vouloir", back: "to want", pos: "verb", notes: "avoir; irregular: je veux", example: "Je veux apprendre le français.", exampleTranslation: "I want to learn French." },
    { front: "grand", back: "big; tall", pos: "adjective", notes: "f. grande", example: "Il est très grand.", exampleTranslation: "He is very tall." },
  ],
  hi: [
    { front: "नमस्ते", back: "hello", pos: "expression", pronunciation: "namaste", example: "नमस्ते, आप कैसे हैं?", exampleTranslation: "Hello, how are you?" },
    { front: "धन्यवाद", back: "thank you", pos: "expression", pronunciation: "dhanyavaad", notes: "informal: शुक्रिया (shukriyaa)", example: "आपकी मदद के लिए धन्यवाद।", exampleTranslation: "Thank you for your help." },
    { front: "पानी", back: "water", pos: "noun", pronunciation: "paanii", notes: "m.", example: "मुझे पानी चाहिए।", exampleTranslation: "I need water." },
    { front: "चाहना", back: "to want", pos: "verb", pronunciation: "chaahnaa", example: "मैं चाय चाहता हूँ।", exampleTranslation: "I want tea." },
    { front: "बड़ा", back: "big", pos: "adjective", pronunciation: "baRaa", notes: "variable: बड़ी, बड़े", example: "यह घर बड़ा है।", exampleTranslation: "This house is big." },
  ],
  zh: [
    { front: "你好", back: "hello", pos: "expression", pronunciation: "nǐ hǎo", example: "你好，你叫什么名字？", exampleTranslation: "Hello, what's your name?" },
    { front: "谢谢", back: "thank you", pos: "expression", pronunciation: "xièxie", example: "谢谢你的帮助。", exampleTranslation: "Thanks for your help." },
    { front: "水", back: "water", pos: "noun", pronunciation: "shuǐ", notes: "MW 杯 bēi (a glass of)", example: "我要一杯水。", exampleTranslation: "I want a glass of water." },
    { front: "要", back: "to want", pos: "verb", pronunciation: "yào", example: "你要什么？", exampleTranslation: "What do you want?" },
    { front: "大", back: "big", pos: "adjective", pronunciation: "dà", example: "这个房子很大。", exampleTranslation: "This house is big." },
  ],
};

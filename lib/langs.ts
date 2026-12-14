// Single source of truth for supported languages and the "selected language" cookie.
export const LANGS = [
  { code: "es", label: "Spanish", english: "Spanish" },
  { code: "ar", label: "Arabic (Egypt)", english: "Egyptian Arabic" },
  { code: "hi", label: "Hindi", english: "Hindi" },
  { code: "zh", label: "Chinese", english: "Mandarin Chinese" },
  { code: "fr", label: "French", english: "French" },
] as const;

export type LangCode = (typeof LANGS)[number]["code"];

export const LANG_CODES = LANGS.map((l) => l.code) as LangCode[];
export const DEFAULT_LANG: LangCode = "es";
export const LANG_COOKIE = "lg_lang";

export function isLangCode(v: unknown): v is LangCode {
  return typeof v === "string" && (LANG_CODES as string[]).includes(v);
}

export function langLabel(code: string): string {
  return LANGS.find((l) => l.code === code)?.label ?? code;
}

/** Client-side: remember the chosen language so pages opened without ?lang= use it. */
export function rememberLang(code: string, basePath = "") {
  if (typeof document === "undefined" || !isLangCode(code)) return;
  const path = basePath || "/";
  document.cookie = `${LANG_COOKIE}=${code}; path=${path}; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

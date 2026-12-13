"use client";

import { withBasePath } from "@/lib/basePath";

const TASHKEEL_RE =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]/g;

export type TtsPreferenceMode = "local" | "azure" | "browser";

const TTS_PREF_KEY = "lg_egtts_mode";
export const LOCAL_EGTTS_URL = "http://127.0.0.1:8001";

export function isLocalhostOrigin(): boolean {
  if (typeof window === "undefined") return true;
  const h = window.location.hostname;
  return h === "localhost" || h === "127.0.0.1";
}

export function getTtsPreference(): TtsPreferenceMode {
  if (typeof window === "undefined") return "local";
  try {
    const saved = window.localStorage.getItem(TTS_PREF_KEY);
    if (saved === "cloud") return "azure";
    if (saved === "local" || saved === "azure" || saved === "browser") {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return isLocalhostOrigin() ? "local" : "browser";
}

export function setTtsPreference(mode: TtsPreferenceMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TTS_PREF_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function stripTashkeel(text: string): string {
  return (text || "").replace(TASHKEEL_RE, "");
}

let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let activeGeneration = 0;

export function stopSpeaking(): void {
  activeGeneration++;
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.src = "";
    } catch {
      // Ignore cleanup errors
    }
    activeAudio = null;
  }
  if (activeObjectUrl) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // Ignore URL cleanup errors
    }
    activeObjectUrl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore speechSynthesis errors
    }
  }
}

function speakWithBrowser(text: string, lang: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang =
      lang === "ar"
        ? "ar-EG"
        : lang === "es"
        ? "es-ES"
        : lang === "hi"
        ? "hi-IN"
        : lang === "zh"
        ? "zh-CN"
        : lang === "fr"
        ? "fr-FR"
        : "en-US";
    utterance.rate = 0.9;

    const voices = window.speechSynthesis.getVoices();
    let preferred: SpeechSynthesisVoice | undefined;
    if (lang === "ar") {
      preferred =
        voices.find((v) => v.lang.toLowerCase().startsWith("ar-eg")) ||
        voices.find((v) => /egypt/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase().startsWith("ar"));
    } else {
      const prefix =
        lang === "es"
          ? "es"
          : lang === "hi"
          ? "hi"
          : lang === "zh"
          ? "zh"
          : lang === "fr"
          ? "fr"
          : "en";
      preferred = voices.find((v) =>
        v.lang.toLowerCase().startsWith(prefix)
      );
    }
    if (preferred) {
      utterance.voice = preferred;
      if (preferred.lang) utterance.lang = preferred.lang;
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore browser TTS errors
  }
}

async function playAudioBlob(
  blob: Blob,
  gen: number,
  fallbackText: string,
  lang: string
): Promise<boolean> {
  if (gen !== activeGeneration) return true;
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  activeAudio = audio;
  activeObjectUrl = url;

  const cleanup = () => {
    if (activeAudio === audio) activeAudio = null;
    if (activeObjectUrl === url) activeObjectUrl = null;
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore
    }
  };

  audio.onended = cleanup;
  audio.onerror = () => {
    cleanup();
    if (gen === activeGeneration) {
      speakWithBrowser(fallbackText, lang);
    }
  };

  try {
    await audio.play();
    return true;
  } catch {
    cleanup();
    return false;
  }
}

export async function speakText(text: string, lang: string): Promise<void> {
  const trimmed = (text || "").trim();
  if (!trimmed || typeof window === "undefined") return;

  stopSpeaking();
  const gen = activeGeneration;

  if (lang === "ar") {
    const pref = getTtsPreference();

    if (pref === "browser") {
      speakWithBrowser(trimmed, lang);
      return;
    }

    // Tier 1: If user opted into Local EGTTS from a hosted domain, try their local 127.0.0.1:8001 directly
    if (pref === "local" && !isLocalhostOrigin()) {
      try {
        const directRes = await fetch(`${LOCAL_EGTTS_URL}/tts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: trimmed, lang: "ar" }),
          signal: AbortSignal.timeout(15000),
        });
        if (gen !== activeGeneration) return;
        if (directRes.ok) {
          const blob = await directRes.blob();
          const played = await playAudioBlob(blob, gen, trimmed, lang);
          if (played) return;
        }
      } catch {
        if (gen !== activeGeneration) return;
      }
    }

    // Tier 2: App backend (/api/pronounce) — local disk cache + local EGTTS, or user/server Azure ar-EG in cloud
    try {
      const res = await fetch(withBasePath("/api/pronounce"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed, lang: "ar", mode: pref }),
      });

      if (gen !== activeGeneration) return;

      if (res.ok) {
        const blob = await res.blob();
        const played = await playAudioBlob(blob, gen, trimmed, lang);
        if (played) return;
      }
    } catch {
      if (gen !== activeGeneration) return;
    }
  }

  // Tier 3: Zero-setup Browser TTS fallback
  if (gen === activeGeneration) {
    speakWithBrowser(trimmed, lang);
  }
}

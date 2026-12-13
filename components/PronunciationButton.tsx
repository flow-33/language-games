"use client";

import { useState, useEffect } from "react";
import { Volume2 } from "lucide-react";
import { withBasePath } from "@/lib/basePath";

type PronunciationButtonProps = {
  text: string;
  lang: string; // Language code: "ar", "es", "en", etc.
  className?: string;
};

export function PronunciationButton({ text, lang, className = "" }: PronunciationButtonProps) {
  const [speaking, setSpeaking] = useState(false);

  async function speakWithEGTTS(text: string): Promise<boolean> {
    try {
      const response = await fetch(withBasePath("/api/pronounce"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, lang }),
      });

      if (!response.ok) {
        return false; // Service unavailable, fall back to browser TTS
      }

      const audioBlob = await response.blob();
      const audioUrl = URL.createObjectURL(audioBlob);
      const audio = new Audio(audioUrl);

      setSpeaking(true);
      audio.play();

      audio.onended = () => {
        setSpeaking(false);
        URL.revokeObjectURL(audioUrl);
      };

      audio.onerror = () => {
        setSpeaking(false);
        URL.revokeObjectURL(audioUrl);
        return false; // Fall back to browser TTS
      };

      return true; // Success
    } catch (error) {
      console.warn("[PronunciationButton] EGTTS service unavailable, falling back to browser TTS:", error);
      return false; // Fall back to browser TTS
    }
  }

  function speakWithBrowserTTS(text: string) {
    // Check if browser supports speech synthesis
    if (!("speechSynthesis" in window)) {
      alert("Your browser doesn't support text-to-speech. Please use a modern browser.");
      return;
    }

    // Cancel any ongoing speech
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text.trim());
    
    // Set language
    utterance.lang = lang === "ar" ? "ar-EG" : // Arabic (Egypt)
                    lang === "es" ? "es-ES" : // Spanish (Spain)
                    lang === "hi" ? "hi-IN" : // Hindi (India)
                    lang === "zh" ? "zh-CN" : // Chinese (China)
                    lang === "fr" ? "fr-FR" : // French (France)
                    "en-US"; // Default to English

    // Configure voice settings
    utterance.rate = 0.9; // Slightly slower for clarity
    utterance.pitch = 1;
    utterance.volume = 1;

    // Try to find a native voice for the language
    const voices = window.speechSynthesis.getVoices();
    let preferredVoice: SpeechSynthesisVoice | undefined;

    if (lang === "ar") {
      // 1) Prefer explicit Egyptian Arabic voices
      preferredVoice =
        voices.find(v => v.lang.toLowerCase().startsWith("ar-eg")) ||
        voices.find(v => /egypt/i.test(v.name)) ||
        voices.find(v => v.lang.toLowerCase().startsWith("ar"));
    } else {
      const langPrefix =
        lang === "es" ? "es" :
        lang === "hi" ? "hi" :
        lang === "zh" ? "zh" :
        lang === "fr" ? "fr" : "en";

      preferredVoice = voices.find(v => v.lang.toLowerCase().startsWith(langPrefix));
    }

    if (preferredVoice) {
      utterance.voice = preferredVoice;
      // Keep utterance.lang in sync with the chosen voice
      if (preferredVoice.lang) utterance.lang = preferredVoice.lang;
    }

    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);

    window.speechSynthesis.speak(utterance);
  }

  async function speak() {
    if (!text || !text.trim()) return;

    // For Arabic, try EGTTS first, then fall back to browser TTS
    if (lang === "ar") {
      const success = await speakWithEGTTS(text.trim());
      if (!success) {
        speakWithBrowserTTS(text.trim());
      }
    } else {
      // For other languages, use browser TTS directly
      speakWithBrowserTTS(text.trim());
    }
  }

  // Load voices when component mounts (some browsers need this)
  useEffect(() => {
    if ("speechSynthesis" in window) {
      // Some browsers need voices to be loaded
      if (window.speechSynthesis.getVoices().length === 0) {
        window.speechSynthesis.addEventListener("voiceschanged", () => {
          // Voices loaded
        });
      }
    }
  }, []);

  if (!text || !text.trim()) return null;

  return (
    <button
      onClick={speak}
      className={`inline-flex items-center justify-center p-1.5 rounded hover:bg-slate-100 transition-colors ${
        speaking ? "bg-slate-200" : ""
      } ${className}`}
      title={`Pronounce: ${text}`}
      aria-label={`Pronounce ${text}`}
    >
      <Volume2 className={`w-4 h-4 ${speaking ? "text-blue-600" : "text-slate-600"}`} />
    </button>
  );
}


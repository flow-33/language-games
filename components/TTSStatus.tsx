"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Volume2,
  Loader2,
  CheckCircle2,
  RefreshCw,
  Copy,
  Check,
  ChevronDown,
  Info,
  ExternalLink,
} from "lucide-react";
import {
  getTtsPreference,
  setTtsPreference,
  isLocalhostOrigin,
  LOCAL_EGTTS_URL,
  TtsPreferenceMode,
} from "@/lib/speak";
import { withBasePath } from "@/lib/basePath";

type LoadingState = {
  status: "idle" | "loading" | "loaded" | "error";
  stage: string | null;
  progress: number;
  message: string;
  error: string | null;
  memory_mb: number;
};

type TTSStatusData = {
  available: boolean;
  model_loaded: boolean;
  device: string;
  fallback?: string;
  azureConfigured?: boolean;
  isHosted?: boolean;
  loading: LoadingState;
};

export function TTSStatus() {
  const [status, setStatus] = useState<TTSStatusData | null>(null);
  const [pref, setPref] = useState<TtsPreferenceMode>("local");
  const [open, setOpen] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<{ kind: "info" | "warn"; text: string } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPref(getTtsPreference());
  }, []);

  const fetchStatus = useCallback(async () => {
    const currentPref = getTtsPreference();
    const hosted = !isLocalhostOrigin();

    // If hosted and user opted into Local EGTTS, probe their own 127.0.0.1:8001 directly
    if (hosted && currentPref === "local") {
      try {
        const localRes = await fetch(`${LOCAL_EGTTS_URL}/status`, {
          cache: "no-store",
          signal: AbortSignal.timeout(2000),
        });
        if (localRes.ok) {
          const d = await localRes.json();
          setStatus({
            available: true,
            model_loaded: Boolean(d.model_loaded),
            device: d.device || "local",
            isHosted: true,
            loading: d.loading,
          });
          return;
        }
      } catch {
        // Fall through to /api/tts-status
      }
    }

    try {
      const res = await fetch(withBasePath("/api/tts-status"), { cache: "no-store" });
      if (!res.ok) {
        setStatus({
          available: false,
          model_loaded: false,
          device: "browser",
          fallback: "browser",
          loading: {
            status: "idle",
            stage: null,
            progress: 0,
            message: "Using browser speech synthesis",
            error: null,
            memory_mb: 0,
          },
        });
        return;
      }
      const data = await res.json();
      setStatus({
        available: Boolean(data.available),
        model_loaded: Boolean(data.model_loaded),
        device: data.device || "browser",
        fallback: data.fallback,
        azureConfigured: Boolean(data.azureConfigured),
        isHosted: Boolean(data.isHosted),
        loading: data.loading || {
          status: "idle",
          stage: null,
          progress: 0,
          message: "Using browser speech synthesis",
          error: null,
          memory_mb: 0,
        },
      });
    } catch {
      setStatus({
        available: false,
        model_loaded: false,
        device: "browser",
        fallback: "browser",
        loading: {
          status: "idle",
          stage: null,
          progress: 0,
          message: "Using browser speech synthesis",
          error: null,
          memory_mb: 0,
        },
      });
    }
  }, []);

  const isActivelyLoading = Boolean(
    status?.available &&
      !status.model_loaded &&
      status.loading?.status === "loading"
  );

  useEffect(() => {
    fetchStatus();
    const intervalMs = isActivelyLoading ? 2000 : 30000;
    const interval = setInterval(fetchStatus, intervalMs);
    return () => clearInterval(interval);
  }, [fetchStatus, isActivelyLoading]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    const onPrefChanged = () => {
      setPref(getTtsPreference());
      fetchStatus();
    };
    window.addEventListener("lg-tts-pref-changed", onPrefChanged);
    return () => window.removeEventListener("lg-tts-pref-changed", onPrefChanged);
  }, [fetchStatus]);

  const handleReload = async () => {
    setReloading(true);
    setNotice(null);
    try {
      const res = await fetch(withBasePath("/api/tts-reload"), { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (data?.ok === false) {
        setNotice({
          kind: "warn",
          text:
            data.error ||
            "Local EGTTS service could not start. Browser TTS remains active.",
        });
      } else if (res.ok) {
        setNotice({
          kind: "info",
          text: data.message || "Local EGTTS service starting...",
        });
        await fetchStatus();
      } else {
        setNotice({
          kind: "warn",
          text: data?.error || "Could not start local EGTTS service.",
        });
      }
    } catch {
      setNotice({
        kind: "warn",
        text: "Could not reach local TTS endpoint. Browser TTS remains active.",
      });
    } finally {
      setReloading(false);
    }
  };

  const handleCopyCommand = async () => {
    const command = "powershell -ExecutionPolicy Bypass -File services/setup_tts.ps1";
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const updatePref = (next: TtsPreferenceMode) => {
    setTtsPreference(next);
    setPref(next);
    fetchStatus();
  };

  const available = Boolean(status?.available);
  const modelLoaded = Boolean(status?.model_loaded);
  const loadingState = status?.loading;
  const memoryGB = loadingState ? (loadingState.memory_mb / 1024).toFixed(2) : "0.00";
  const azureConfigured = Boolean(status?.azureConfigured);
  const isLocal = isLocalhostOrigin();

  let pillClass =
    "bg-slate-100 text-slate-700 hover:bg-slate-200/80 ring-slate-200";
  let pillLabel = "Arabic TTS: Browser Voice";
  let pillIcon = <Volume2 className="w-3.5 h-3.5 text-slate-500" />;

  if (!status) {
    pillLabel = "Arabic TTS: Checking...";
    pillIcon = <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />;
  } else if (pref === "browser") {
    pillLabel = "Arabic TTS: Browser Voice";
  } else if (available && modelLoaded) {
    pillClass =
      "bg-emerald-50 text-emerald-700 hover:bg-emerald-100/80 ring-emerald-200";
    pillLabel = "Arabic TTS: Local EGTTS Ready";
    pillIcon = <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />;
  } else if (isActivelyLoading) {
    pillClass = "bg-sky-50 text-sky-700 hover:bg-sky-100/80 ring-sky-200";
    pillLabel = `Arabic TTS: Loading (${loadingState?.progress ?? 0}%)`;
    pillIcon = <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" />;
  } else if (available && !modelLoaded) {
    pillClass = "bg-sky-50 text-sky-700 hover:bg-sky-100/80 ring-sky-200";
    pillLabel = "Arabic TTS: Local Standby";
    pillIcon = <Volume2 className="w-3.5 h-3.5 text-sky-600" />;
  } else if (azureConfigured) {
    pillClass = "bg-sky-50 text-sky-700 hover:bg-sky-100/80 ring-sky-200";
    pillLabel = "Arabic TTS: Cloud Egyptian";
    pillIcon = <Volume2 className="w-3.5 h-3.5 text-sky-600" />;
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors ${pillClass}`}
        aria-expanded={open}
        title="Egyptian Arabic pronunciation settings"
      >
        {pillIcon}
        <span>{pillLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-70 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white p-4 shadow-xl ring-1 ring-slate-200 z-40 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                Egyptian Arabic Pronunciation
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                {available && modelLoaded
                  ? `Local EGTTS active (${(status?.device || "cpu").toUpperCase()} • ${memoryGB} GB)`
                  : azureConfigured && pref !== "browser"
                  ? "Using cloud Egyptian Arabic voice with browser fallback."
                  : "Browser speech synthesis is active by default (zero setup)."}
              </p>
            </div>
            {available && modelLoaded && (
              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                Ready
              </span>
            )}
          </div>

          {/* Mode selector */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500">
              Voice source preference
            </div>
            <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => updatePref(isLocal ? "local" : "azure")}
                className={`rounded-md py-1.5 transition-colors ${
                  pref !== "browser"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Enhanced (EGTTS / Cloud)
              </button>
              <button
                type="button"
                onClick={() => updatePref("browser")}
                className={`rounded-md py-1.5 transition-colors ${
                  pref === "browser"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Browser Only
              </button>
            </div>

            {!isLocal && (
              <label className="flex items-center gap-2 pt-1 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pref === "local"}
                  onChange={(e) => updatePref(e.target.checked ? "local" : "azure")}
                  className="rounded border-slate-300 text-sky-600"
                />
                <span>Use Local EGTTS running on my PC (127.0.0.1:8001)</span>
              </label>
            )}
          </div>

          {/* Optional EGTTS credit & local setup */}
          <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 space-y-2 ring-1 ring-slate-200/70">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">
                Optional: Local Egyptian Arabic Voice
              </span>
              <a
                href="https://huggingface.co/OmarSamir/EGTTS-V0.1"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-sky-700 hover:underline font-medium"
              >
                EGTTS-V0.1
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <p className="leading-relaxed text-[11px] text-slate-600">
              Powered by{" "}
              <a
                href="https://huggingface.co/OmarSamir/EGTTS-V0.1"
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-slate-900"
              >
                OmarSamir/EGTTS-V0.1
              </a>{" "}
              (XTTS v2, coqui-public-model-license), with our flashcard tweaks: terminal punctuation EOS cues, low-temp decoding + dynamic token cap, anti-hallucination retry/silence trim, and local WAV caching.
            </p>
            <p className="leading-relaxed text-[11px] text-slate-600">
              Configure your own Azure Speech key or default TTS source in Profile Settings (click your account name in the top right).
            </p>
            <div className="flex items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-mono text-slate-700 ring-1 ring-slate-200">
              <code className="flex-1 truncate">
                powershell -ExecutionPolicy Bypass -File services/setup_tts.ps1
              </code>
              <button
                type="button"
                onClick={handleCopyCommand}
                className="p-1 rounded hover:bg-slate-100 text-slate-600 flex-shrink-0"
                title="Copy Windows setup command"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {available && isActivelyLoading && loadingState && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-600">
                <span>{loadingState.stage || "Loading model..."}</span>
                <span className="font-medium">{loadingState.progress}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-2 rounded-full bg-sky-600 transition-all duration-300"
                  style={{ width: `${Math.max(loadingState.progress, 5)}%` }}
                />
              </div>
            </div>
          )}

          {isLocal && (
            <button
              type="button"
              onClick={handleReload}
              disabled={reloading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${reloading ? "animate-spin" : ""}`}
              />
              {modelLoaded
                ? "Reload Local EGTTS Model"
                : available
                ? "Load Local EGTTS Model"
                : "Start Local EGTTS"}
            </button>
          )}

          {notice && (
            <div
              className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${
                notice.kind === "warn"
                  ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                  : "bg-sky-50 text-sky-800 ring-1 ring-sky-200"
              }`}
            >
              <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
              <span>{notice.text}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

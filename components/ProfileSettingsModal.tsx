"use client";

import { useState, useEffect } from "react";
import {
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Volume2,
  Sparkles,
  KeyRound,
  Trash2,
} from "lucide-react";
import { withBasePath } from "@/lib/basePath";
import {
  getTtsPreference,
  setTtsPreference,
  TtsPreferenceMode,
} from "@/lib/speak";

export type SafeUserProfile = {
  id: string;
  email: string;
  name: string | null;
  ttsPreference?: TtsPreferenceMode | null;
  azureRegion?: string | null;
  hasAzureKey?: boolean;
  aiEnabled?: boolean;
  serverAzureAvailable?: boolean;
};

export function ProfileSettingsModal({
  open,
  initialUser,
  onClose,
  onSaved,
}: {
  open: boolean;
  initialUser: SafeUserProfile;
  onClose: () => void;
  onSaved: (updated: SafeUserProfile) => void;
}) {
  const [name, setName] = useState(initialUser.name || "");
  const [ttsPreference, setTtsPrefState] = useState<TtsPreferenceMode>(
    initialUser.ttsPreference || getTtsPreference()
  );
  const [azureRegion, setAzureRegion] = useState(
    initialUser.azureRegion || ""
  );
  const [azureKeyInput, setAzureKeyInput] = useState("");
  const [hasAzureKey, setHasAzureKey] = useState(
    Boolean(initialUser.hasAzureKey)
  );
  const [clearAzureKey, setClearAzureKey] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSavedMsg(null);
    setAzureKeyInput("");
    setClearAzureKey(false);

    fetch(withBasePath("/api/profile"), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) {
          setName(data.user.name || "");
          setTtsPrefState(data.user.ttsPreference || getTtsPreference());
          setAzureRegion(data.user.azureRegion || "");
          setHasAzureKey(Boolean(data.user.hasAzureKey));
        }
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);

    if (
      ttsPreference === "azure" &&
      !initialUser.serverAzureAvailable &&
      !hasAzureKey &&
      (!azureKeyInput.trim() || !azureRegion.trim())
    ) {
      setError(
        "Enter both your Azure Speech Key and Azure Region to use Azure Neural TTS (or choose Browser / Local EGTTS)."
      );
      return;
    }

    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: name.trim() || null,
        ttsPreference,
        azureRegion: azureRegion.trim() || null,
      };
      if (clearAzureKey) {
        body.azureSpeechKey = null;
      } else if (azureKeyInput.trim()) {
        body.azureSpeechKey = azureKeyInput.trim();
      }

      const res = await fetch(withBasePath("/api/profile"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to save settings.");
        return;
      }

      setTtsPreference(ttsPreference);
      window.dispatchEvent(new Event("lg-tts-pref-changed"));
      setHasAzureKey(Boolean(data.user?.hasAzureKey));
      setAzureKeyInput("");
      setClearAzureKey(false);
      setSavedMsg("Settings saved.");
      if (data.user) {
        onSaved(data.user);
      }
      setTimeout(() => {
        onClose();
      }, 650);
    } catch {
      setError("Network error while saving settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-xs sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200 overflow-y-auto max-h-[92dvh] pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Profile & Speech Settings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{initialUser.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-700 ring-1 ring-red-200">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {savedMsg && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{savedMsg}</span>
            </div>
          )}

          {/* Account & AI Status */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Optional display name"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200/70">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-slate-500" />
                <div>
                  <div className="text-xs font-medium text-slate-800">
                    AI Tests & Appeals
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {initialUser.aiEnabled
                      ? "Enabled for your account"
                      : "Owner-only on this hosted instance (Learn & Practice are free)"}
                  </div>
                </div>
              </div>
              <span
                className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  initialUser.aiEnabled
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {initialUser.aiEnabled ? "Active" : "Owner Only"}
              </span>
            </div>
          </div>

          {/* Egyptian Arabic TTS Source */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <Volume2 className="w-4 h-4 text-sky-600" />
              <span>Egyptian Arabic TTS Source</span>
            </div>

            <div className="grid gap-2">
              <label
                className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                  ttsPreference === "browser"
                    ? "border-sky-500 bg-sky-50/40"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="ttsSource"
                  value="browser"
                  checked={ttsPreference === "browser"}
                  onChange={() => setTtsPrefState("browser")}
                  className="mt-0.5 text-sky-600"
                />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Browser Speech Synthesis (Default)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Uses your browser&apos;s built-in Arabic voice with zero setup or API keys.
                  </div>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                  ttsPreference === "azure"
                    ? "border-sky-500 bg-sky-50/40"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="ttsSource"
                  value="azure"
                  checked={ttsPreference === "azure"}
                  onChange={() => setTtsPrefState("azure")}
                  className="mt-0.5 text-sky-600"
                />
                <div className="flex-1">
                  <div className="text-xs font-semibold text-slate-900">
                    Azure Neural TTS (ar-EG-SalmaNeural)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Natural Egyptian Arabic voice using your own free-tier Azure Speech key (500k chars/month free on Azure F0).
                  </div>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                  ttsPreference === "local"
                    ? "border-sky-500 bg-sky-50/40"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="ttsSource"
                  value="local"
                  checked={ttsPreference === "local"}
                  onChange={() => setTtsPrefState("local")}
                  className="mt-0.5 text-sky-600"
                />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Local EGTTS (127.0.0.1:8001)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Connects to{" "}
                    <a
                      href="https://huggingface.co/OmarSamir/EGTTS-V0.1"
                      target="_blank"
                      rel="noreferrer"
                      className="underline hover:text-slate-800"
                    >
                      OmarSamir/EGTTS-V0.1
                    </a>{" "}
                    running on your own PC (GPU recommended).
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* Azure Credentials */}
          <div className="rounded-xl bg-slate-50 p-3.5 space-y-3 ring-1 ring-slate-200/70">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <KeyRound className="w-3.5 h-3.5 text-slate-600" />
                <span>Your Azure Speech Credentials (Encrypted)</span>
              </div>
              {hasAzureKey && !clearAzureKey && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  Saved ✓
                </span>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Azure Speech Key
                </label>
                <input
                  type="password"
                  value={azureKeyInput}
                  onChange={(e) => {
                    setAzureKeyInput(e.target.value);
                    if (e.target.value) setClearAzureKey(false);
                  }}
                  placeholder={
                    hasAzureKey && !clearAzureKey
                      ? "•••••••••••• (leave blank to keep)"
                      : "Paste subscription key"
                  }
                  autoComplete="off"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Azure Region
                </label>
                <input
                  type="text"
                  value={azureRegion}
                  onChange={(e) => setAzureRegion(e.target.value)}
                  placeholder="e.g., eastus, westeurope"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>
            </div>

            {hasAzureKey && !clearAzureKey && (
              <button
                type="button"
                onClick={() => {
                  setClearAzureKey(true);
                  setAzureKeyInput("");
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:text-red-700"
              >
                <Trash2 className="w-3 h-3" />
                Remove saved Azure key
              </button>
            )}
            {clearAzureKey && (
              <p className="text-[11px] text-amber-700">
                Saved key will be removed when you click Save Settings.
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

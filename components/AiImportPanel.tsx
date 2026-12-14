"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, ChevronDown, Sparkles, AlertCircle } from "lucide-react";
import { withBasePath } from "@/lib/basePath";
import { langLabel } from "@/lib/langs";
import { parseVocabText, VocabEntry, POS_TYPES } from "@/lib/vocab-format";
import { vocabPrompt } from "@/lib/vocab-prompts";
import { PosBadge } from "@/components/PosBadge";

type FolderOption = { id: string; path: string };

export function AiImportPanel({ lang, onDone }: { lang: string; onDone: (msg: string) => void }) {
  const prompt = useMemo(() => vocabPrompt(lang), [lang]);
  const [copied, setCopied] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [raw, setRaw] = useState("");
  const [entries, setEntries] = useState<VocabEntry[]>([]);
  const [deckName, setDeckName] = useState("");
  const [folderId, setFolderId] = useState("");
  const [folders, setFolders] = useState<FolderOption[]>([]);
  const [skipped, setSkipped] = useState<{ line: number; text: string; reason: string }[]>([]);
  const [langWarning, setLangWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(withBasePath(`/api/folders?lang=${lang}`))
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => setFolders((list || []).map((f: any) => ({ id: f.id, path: f.path }))))
      .catch(() => setFolders([]));
  }, [lang]);

  function onPaste(text: string) {
    setRaw(text);
    const parsed = parseVocabText(text);
    setEntries(parsed.entries);
    setSkipped(parsed.skipped);
    if (parsed.deckName && !deckName) setDeckName(parsed.deckName);
    setLangWarning(
      parsed.lang && parsed.lang !== lang
        ? `This list says it is ${langLabel(parsed.lang)}, but you are importing into ${langLabel(lang)}. Switch language at the top if that's wrong.`
        : null
    );
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setShowPrompt(true);
    }
  }

  const selected = entries.filter((e) => e.selected);

  async function submit() {
    setError(null);
    if (!deckName.trim()) return setError("Give the deck a name.");
    if (selected.length === 0) return setError("Select at least one card.");
    setBusy(true);
    try {
      const res = await fetch(withBasePath("/api/import"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lang,
          deckName: deckName.trim(),
          folderId: folderId || null,
          cards: selected.map(({ selected: _s, ...c }) => c),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Import failed");
      setRaw("");
      setEntries([]);
      onDone(`Imported ${data.inserted} cards into "${deckName.trim()}".`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const rtl = lang === "ar";

  return (
    <div className="grid gap-4">
      <ol className="grid gap-4">
        <li className="rounded-xl border border-slate-200 p-3 sm:p-4">
          <div className="text-sm font-semibold text-slate-900">1. Copy the {langLabel(lang)} prompt</div>
          <p className="text-xs text-slate-500 mt-1">
            Paste it into ChatGPT, Claude, Gemini or any AI, and replace the last part with your lesson, text, transcript
            or notes. The AI answers with a list in a fixed format that this app reads.
          </p>
          <div className="flex flex-wrap gap-2 mt-3">
            <button
              type="button"
              onClick={copyPrompt}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 text-white px-3 py-2 text-sm font-medium min-h-[40px]"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? "Prompt copied" : "Copy prompt"}
            </button>
            <button
              type="button"
              onClick={() => setShowPrompt((s) => !s)}
              aria-expanded={showPrompt}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 min-h-[40px]"
            >
              {showPrompt ? "Hide" : "Show"} prompt <ChevronDown className={`w-4 h-4 transition-transform ${showPrompt ? "rotate-180" : ""}`} />
            </button>
          </div>
          {showPrompt && (
            <textarea
              readOnly
              value={prompt}
              aria-label="Prompt text"
              className="mt-3 w-full min-h-[220px] rounded-lg border-slate-200 bg-slate-50 font-mono text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
          )}
        </li>

        <li className="rounded-xl border border-slate-200 p-3 sm:p-4">
          <label htmlFor="ai-output" className="text-sm font-semibold text-slate-900">
            2. Paste the AI&apos;s answer
          </label>
          <textarea
            id="ai-output"
            className="mt-2 w-full min-h-[140px] rounded-lg border-slate-300 font-mono text-base sm:text-xs"
            placeholder={"#LG-VOCAB v1 lang=" + lang + "\n#deck: …\nterm | translation | type | pronunciation | notes | example | example translation"}
            value={raw}
            onChange={(e) => onPaste(e.target.value)}
          />
          {raw && entries.length === 0 && (
            <p className="text-xs text-red-700 mt-1 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" /> No cards found. Make sure each line has fields separated by &quot;|&quot;.
            </p>
          )}
          {langWarning && <p className="text-xs text-amber-700 mt-1">{langWarning}</p>}
          {skipped.length > 0 && (
            <details className="text-xs text-slate-500 mt-1">
              <summary>{skipped.length} line(s) skipped</summary>
              <ul className="mt-1 grid gap-0.5">
                {skipped.slice(0, 20).map((s) => (
                  <li key={s.line}>
                    Line {s.line} ({s.reason}): <span className="font-mono">{s.text.slice(0, 80)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </li>
      </ol>

      {entries.length > 0 && (
        <div className="grid gap-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-slate-600" htmlFor="ai-deck">Deck name</label>
              <input
                id="ai-deck"
                className="w-full rounded-lg border-slate-300 text-base sm:text-sm"
                value={deckName}
                onChange={(e) => setDeckName(e.target.value)}
                placeholder="e.g. Lesson 4 - At the market"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600" htmlFor="ai-folder">Folder (optional)</label>
              <select
                id="ai-folder"
                className="w-full rounded-lg border-slate-300 text-base sm:text-sm"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
              >
                <option value="">No folder</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.path}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-slate-800">
              {selected.length} of {entries.length} cards selected
            </span>
            <span className="flex gap-2">
              <button type="button" className="text-xs underline" onClick={() => setEntries((es) => es.map((e) => ({ ...e, selected: true })))}>All</button>
              <button type="button" className="text-xs underline" onClick={() => setEntries((es) => es.map((e) => ({ ...e, selected: false })))}>None</button>
            </span>
          </div>

          <ul className="max-h-[340px] overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
            {entries.map((e, i) => (
              <li key={i} className={`p-2.5 flex gap-3 items-start ${e.selected ? "bg-white" : "bg-slate-50 opacity-60"}`}>
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 rounded"
                  checked={e.selected}
                  aria-label={`Import ${e.front}`}
                  onChange={() => setEntries((es) => es.map((x, j) => (j === i ? { ...x, selected: !x.selected } : x)))}
                />
                <div className="min-w-0 grid gap-0.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900" dir={rtl ? "rtl" : undefined}>{e.front}</span>
                    <select
                      aria-label={`Type of ${e.front}`}
                      className="rounded border-slate-200 text-[11px] py-0 pl-1 pr-6"
                      value={e.pos ?? ""}
                      onChange={(ev) =>
                        setEntries((es) => es.map((x, j) => (j === i ? { ...x, pos: (ev.target.value || null) as any } : x)))
                      }
                    >
                      <option value="">no type</option>
                      {POS_TYPES.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                    <PosBadge pos={e.pos} className="hidden sm:inline-block" />
                    {e.pronunciation && <span className="text-xs italic text-slate-500">{e.pronunciation}</span>}
                  </div>
                  <div className="text-sm text-slate-700">{e.back}</div>
                  {e.notes && <div className="text-xs text-slate-500">{e.notes}</div>}
                  {e.example && (
                    <div className="text-xs text-slate-500">
                      <span dir={rtl ? "rtl" : undefined}>{e.example}</span>
                      {e.exampleTranslation ? ` · ${e.exampleTranslation}` : ""}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button
            type="button"
            onClick={submit}
            disabled={busy || selected.length === 0}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 text-white px-4 py-3 text-sm font-medium disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" /> {busy ? "Importing…" : `Import ${selected.length} cards`}
          </button>
        </div>
      )}
    </div>
  );
}

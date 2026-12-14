"use client";

import { DEFAULT_LANG } from "@/lib/langs";

import { useState, useMemo, ChangeEvent } from "react";
import { useSearchParams } from "next/navigation";
import { parseCSVorTSV, extractVocabCards, ParsedCard } from "@/lib/csv-parser";
import { withBasePath } from "@/lib/basePath";

export default function Add() {
  const search = useSearchParams();
  const selectedLang = search.get("lang") || DEFAULT_LANG;

  // Add Single Card State
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [tags, setTags] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Import Block State
  const [inputTab, setInputTab] = useState<"paste" | "upload">("paste");
  const [deck, setDeck] = useState("");
  const [rawContent, setRawContent] = useState("");
  const [parseMode, setParseMode] = useState<"vocab_only" | "all">("vocab_only");
  const [fileName, setFileName] = useState<string | null>(null);

  // Preview state (allows checking/unchecking and inline edits)
  const [parsedCards, setParsedCards] = useState<ParsedCard[]>([]);

  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);

  // Process text whenever content or mode changes
  const handleContentChange = (text: string, mode = parseMode, suggestedDeckName?: string) => {
    setRawContent(text);
    if (!text.trim()) {
      setParsedCards([]);
      return;
    }
    const rows = parseCSVorTSV(text);
    const extracted = extractVocabCards(rows, mode);
    setParsedCards(extracted);

    if (suggestedDeckName && !deck) {
      setDeck(suggestedDeckName);
    }
  };

  // File Upload handler
  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const baseName = file.name.replace(/\.[^/.]+$/, "");
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      handleContentChange(text, parseMode, baseName);
    };
    reader.readAsText(file);
  };

  // Toggle card selection
  const toggleCardSelection = (index: number) => {
    setParsedCards((prev) =>
      prev.map((c, i) => (i === index ? { ...c, selected: !c.selected } : c))
    );
  };

  const toggleSelectAll = (select: boolean) => {
    setParsedCards((prev) => prev.map((c) => ({ ...c, selected: select })));
  };

  const updateCardText = (index: number, field: "front" | "back", value: string) => {
    setParsedCards((prev) =>
      prev.map((c, i) => (i === index ? { ...c, [field]: value } : c))
    );
  };

  const selectedCount = useMemo(
    () => parsedCards.filter((c) => c.selected).length,
    [parsedCards]
  );

  async function submitSingleCard(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    if (!front.trim() || !back.trim()) {
      setError("Please fill both term and translation.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(withBasePath("/api/cards"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lang: selectedLang,
          front: front.trim(),
          back: back.trim(),
          tags: tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "Failed to add card");
      }
      setFront("");
      setBack("");
      setTags("");
      setMessage("Card added!");
    } catch (err: any) {
      setError(err?.message || "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitImport(e: React.FormEvent) {
    e.preventDefault();
    setImportMsg(null);
    setImportErr(null);

    const cardsToImport = parsedCards.filter((c) => c.selected && c.front.trim() && c.back.trim());

    if (!deck.trim()) {
      setImportErr("Please provide a deck name.");
      return;
    }

    if (cardsToImport.length === 0) {
      setImportErr("No selected cards to import. Please check at least one term/translation pair.");
      return;
    }

    setImporting(true);
    try {
      const r = await fetch(withBasePath("/api/import"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lang: selectedLang,
          deckName: deck.trim(),
          cards: cardsToImport.map(({ front, back }) => ({ front, back })),
          mode: parseMode,
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || "Import failed");

      setImportMsg(`Successfully imported ${data.inserted} cards into deck "${deck.trim()}"!`);
      setRawContent("");
      setFileName(null);
      setParsedCards([]);
    } catch (e: any) {
      setImportErr(e?.message || "Something went wrong");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="grid gap-10 max-w-4xl pb-16">
      {/* SECTION 1: Single Card Form */}
      <div className="grid gap-4">
        <div className="prose prose-slate">
          <h2>Add a single card</h2>
        </div>
        <form onSubmit={submitSingleCard} className="grid gap-4 rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          {message && <div className="rounded bg-green-50 text-green-700 px-3 py-2 text-sm">{message}</div>}
          {error && <div className="rounded bg-red-50 text-red-700 px-3 py-2 text-sm">{error}</div>}
          <div className="grid gap-1.5 sm:grid-cols-2">
            <div>
              <label className="text-sm font-medium text-slate-700">Term / expression</label>
              <input
                className="w-full mt-1 rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400 text-right"
                dir="rtl"
                placeholder="e.g. تَـكْـييف"
                value={front}
                onChange={(e) => setFront(e.target.value)}
              />
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700">Translation / gloss</label>
              <input
                className="w-full mt-1 rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400"
                placeholder="e.g. air conditioner (AC)"
                value={back}
                onChange={(e) => setBack(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <label className="text-sm font-medium text-slate-700">Tags (comma separated)</label>
            <input
              className="rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400"
              placeholder="vocab, maintenance"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
            />
          </div>
          <div className="flex justify-end">
            <button
              className="inline-flex items-center rounded-md bg-slate-900 text-white px-4 py-2 text-sm font-medium shadow hover:bg-slate-800 disabled:opacity-60"
              disabled={submitting}
            >
              {submitting ? "Adding…" : "Add card"}
            </button>
          </div>
        </form>
      </div>

      {/* SECTION 2: Smart Bulk Vocabulary Importer */}
      <div className="grid gap-4">
        <div className="prose prose-slate">
          <h2>Import Vocabulary (Spreadsheets / CSV / TSV)</h2>
          <p className="text-sm text-slate-500">
            Paste directly from a spreadsheet or CSV/TSV text, or upload a CSV/TSV file (`.csv`, `.tsv`). Auto-filters vocabulary terms and ignores exercises/dialogues.
          </p>
        </div>

        <form onSubmit={submitImport} className="grid gap-5 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          {importMsg && <div className="rounded-md bg-green-50 text-green-700 p-3 text-sm font-medium">{importMsg}</div>}
          {importErr && <div className="rounded-md bg-red-50 text-red-700 p-3 text-sm font-medium">{importErr}</div>}

          {/* Top Options Bar */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-sm font-medium text-slate-700">Deck Name</label>
              <input
                className="w-full mt-1 rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400"
                value={deck}
                onChange={(e) => setDeck(e.target.value)}
                placeholder="e.g., B1 Egyptian Arabic - Maintenance"
              />
            </div>

            <div>
              <label className="text-sm font-medium text-slate-700">Section Filtering</label>
              <select
                className="w-full mt-1 rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400"
                value={parseMode}
                onChange={(e) => {
                  const m = e.target.value as "vocab_only" | "all";
                  setParseMode(m);
                  if (rawContent) handleContentChange(rawContent, m);
                }}
              >
                <option value="vocab_only">Vocabulary Section Only (Auto-detect & stop at Exercises/Dialogues)</option>
                <option value="all">Parse All Sections</option>
              </select>
            </div>
          </div>

          {/* Input Method Switcher */}
          <div className="border-b border-slate-200">
            <nav className="-mb-px flex space-x-6">
              <button
                type="button"
                className={`py-2 px-1 border-b-2 text-sm font-medium ${
                  inputTab === "paste"
                    ? "border-slate-900 text-slate-900"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}
                onClick={() => setInputTab("paste")}
              >
                Paste Table / TSV
              </button>
              <button
                type="button"
                className={`py-2 px-1 border-b-2 text-sm font-medium ${
                  inputTab === "upload"
                    ? "border-slate-900 text-slate-900"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}
                onClick={() => setInputTab("upload")}
              >
                Upload CSV File
              </button>
            </nav>
          </div>

          {/* Input Area */}
          {inputTab === "paste" ? (
            <div className="grid gap-1.5">
              <label className="text-sm font-medium text-slate-700">Paste Table / CSV / TSV Text</label>
              <textarea
                className="min-h-[160px] rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400 font-mono text-sm"
                placeholder="Copy cells from a spreadsheet or two-column term/definition list and press Ctrl+V here..."
                value={rawContent}
                onChange={(e) => handleContentChange(e.target.value)}
              />
            </div>
          ) : (
            <div className="grid gap-2">
              <label className="text-sm font-medium text-slate-700">Select `.csv` or `.tsv` File</label>
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={handleFileUpload}
                className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200 cursor-pointer"
              />
              {fileName && <p className="text-xs text-slate-600 font-mono">Loaded file: {fileName}</p>}
            </div>
          )}

          {/* Preview Table */}
          {parsedCards.length > 0 && (
            <div className="grid gap-3 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                <div className="text-sm font-semibold text-slate-800">
                  Extracted <span className="text-blue-600 font-bold">{selectedCount}</span> of {parsedCards.length} Cards
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSelectAll(true)}
                    className="text-xs px-2.5 py-1 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSelectAll(false)}
                    className="text-xs px-2.5 py-1 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium"
                  >
                    Deselect All
                  </button>
                </div>
              </div>

              <div className="max-h-[360px] overflow-y-auto border border-slate-200 rounded-lg shadow-inner divide-y divide-slate-100 bg-slate-50">
                {parsedCards.map((card, idx) => (
                  <div key={idx} className={`p-3 flex items-start gap-3 transition-colors ${card.selected ? "bg-white" : "bg-slate-50 opacity-60"}`}>
                    <input
                      type="checkbox"
                      checked={card.selected}
                      onChange={() => toggleCardSelection(idx)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-400 cursor-pointer"
                    />
                    <div className="grid sm:grid-cols-2 gap-2 flex-1">
                      <input
                        className="w-full text-sm font-semibold text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-slate-400 focus:bg-white rounded px-2 py-1 transition text-right"
                        dir="rtl"
                        value={card.front}
                        onChange={(e) => updateCardText(idx, "front", e.target.value)}
                      />
                      <input
                        className="w-full text-sm text-slate-700 bg-transparent border border-transparent hover:border-slate-300 focus:border-slate-400 focus:bg-white rounded px-2 py-1 transition"
                        value={card.back}
                        onChange={(e) => updateCardText(idx, "back", e.target.value)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Submit Button */}
          <div className="flex items-center justify-between pt-3 border-t">
            <span className="text-xs text-slate-500">
              {parsedCards.length > 0 ? `${selectedCount} cards selected for deck "${deck || "Untitled Deck"}"` : "Ready to parse"}
            </span>
            <button
              className="inline-flex items-center rounded-md bg-slate-900 text-white px-5 py-2.5 text-sm font-medium shadow hover:bg-slate-800 disabled:opacity-50 transition"
              disabled={importing || selectedCount === 0}
            >
              {importing ? "Importing Flashcards…" : `Import ${selectedCount} Flashcards`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
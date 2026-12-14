"use client";

import { DEFAULT_LANG } from "@/lib/langs";

import { useState, useEffect, useMemo, ChangeEvent } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { X, Plus, Upload, FileText, Check, AlertCircle } from "lucide-react";
import { parseCSVorTSV, extractVocabCards, ParsedCard } from "@/lib/csv-parser";
import { withBasePath } from "@/lib/basePath";
import { AiImportPanel } from "@/components/AiImportPanel";

const LANGS: { code: string; label: string; flag: string }[] = [
  { code: "es", label: "Spanish", flag: "🇪🇸" },
  { code: "ar", label: "Arabic (Egypt)", flag: "🇪🇬" },
  { code: "hi", label: "Hindi", flag: "🇮🇳" },
  { code: "zh", label: "Chinese", flag: "🇨🇳" },
  { code: "fr", label: "French", flag: "🇫🇷" },
];

const PLACEHOLDERS: Record<string, { term: string; translation: string }> = {
  es: { term: "¿Cómo estás?", translation: "How are you?" },
  ar: { term: "ازّيك؟", translation: "How are you?" },
  hi: { term: "आप कैसे हैं?", translation: "How are you?" },
  zh: { term: "你好吗？", translation: "How are you?" },
  fr: { term: "Comment allez-vous?", translation: "How are you?" },
};

type Deck = {
  id: string;
  name: string;
  lang: string;
};

export function AddCardModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const headerLang = searchParams.get("lang") || DEFAULT_LANG;
  
  const [lang, setLang] = useState(headerLang);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [selectedDeckIds, setSelectedDeckIds] = useState<string[]>([]);
  const [newDeckName, setNewDeckName] = useState("");
  const [showNewDeckInput, setShowNewDeckInput] = useState(false);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [loadingDecks, setLoadingDecks] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  // Import block state
  const [inputTab, setInputTab] = useState<"paste" | "upload">("paste");
  const [importDeck, setImportDeck] = useState("");
  const [rawContent, setRawContent] = useState("");
  const [parseMode, setParseMode] = useState<"vocab_only" | "all">("vocab_only");
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedCards, setParsedCards] = useState<ParsedCard[]>([]);

  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"add" | "ai" | "import">("ai");

  // Load decks when language changes
  useEffect(() => {
    if (open && lang) {
      setLoadingDecks(true);
      fetch(withBasePath(`/api/decks?lang=${lang}`))
        .then(r => r.json())
        .then(data => {
          setDecks(data || []);
          setLoadingDecks(false);
        })
        .catch(() => {
          setDecks([]);
          setLoadingDecks(false);
        });
    }
  }, [open, lang]);

  // Update lang when header lang changes
  useEffect(() => {
    setLang(headerLang);
  }, [headerLang]);

  // Reset form when modal closes
  useEffect(() => {
    if (!open) {
      setFront("");
      setBack("");
      setSelectedDeckIds([]);
      setNewDeckName("");
      setShowNewDeckInput(false);
      setImportDeck("");
      setRawContent("");
      setFileName(null);
      setParsedCards([]);
      setMessage(null);
      setError(null);
      setImportMsg(null);
      setImportErr(null);
      setActiveTab("ai");
      setLang(headerLang);
    }
  }, [open, headerLang]);

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    function onEscape(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [open, onClose]);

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

    if (suggestedDeckName && !importDeck) {
      setImportDeck(suggestedDeckName);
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

  async function createDeck(name: string): Promise<string | null> {
    try {
      const res = await fetch(withBasePath("/api/decks"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang, name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to create deck");

      const decksRes = await fetch(withBasePath(`/api/decks?lang=${lang}`));
      const decksData = await decksRes.json();
      setDecks(decksData || []);

      return data.id;
    } catch (err: any) {
      setError(err?.message || "Failed to create deck");
      return null;
    }
  }

  async function handleAddNewDeck() {
    if (!newDeckName.trim()) {
      setError("Please enter a deck name");
      return;
    }
    const deckId = await createDeck(newDeckName.trim());
    if (deckId) {
      setSelectedDeckIds(prev => [...prev, deckId]);
      setNewDeckName("");
      setShowNewDeckInput(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    if (!front.trim() || !back.trim()) {
      setError("Please fill both term and translation.");
      return;
    }
    
    let finalDeckIds = [...selectedDeckIds];
    if (showNewDeckInput && newDeckName.trim()) {
      const newDeckId = await createDeck(newDeckName.trim());
      if (newDeckId) {
        finalDeckIds.push(newDeckId);
      } else {
        return;
      }
    }
    
    setSubmitting(true);
    try {
      const res = await fetch(withBasePath("/api/cards"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lang,
          front: front.trim(),
          back: back.trim(),
          deckIds: finalDeckIds.length > 0 ? finalDeckIds : undefined,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "Failed to add card");
      }
      setFront("");
      setBack("");
      setSelectedDeckIds([]);
      setNewDeckName("");
      setShowNewDeckInput(false);
      setMessage("Card added!");
      setTimeout(() => {
        router.refresh();
        onClose();
      }, 1000);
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

    if (!importDeck.trim()) {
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
          lang,
          deckName: importDeck.trim(),
          cards: cardsToImport.map(({ front, back }) => ({ front, back })),
          mode: parseMode,
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || "Import failed");

      setImportMsg(`Successfully imported ${data.inserted} cards into deck "${importDeck.trim()}"!`);
      setRawContent("");
      setFileName(null);
      setParsedCards([]);
      setTimeout(() => {
        router.refresh();
        onClose();
      }, 1500);
    } catch (e: any) {
      setImportErr(e?.message || "Something went wrong");
    } finally {
      setImporting(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="add-cards-title">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className="relative bg-white rounded-t-2xl sm:rounded-xl shadow-xl max-w-3xl w-full max-h-[92dvh] sm:max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 sm:p-5 border-b">
          <h2 id="add-cards-title" className="text-lg sm:text-xl font-semibold text-slate-900">Add Cards</h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-slate-100 rounded-md transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Language Selector */}
        <div className="px-4 sm:px-6 py-3 border-b bg-slate-50 flex items-center justify-between">
          <label className="text-sm font-medium text-slate-700">
            Language
          </label>
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400 text-sm font-medium"
          >
            {LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.flag} {l.label}
              </option>
            ))}
          </select>
        </div>

        {/* Tabs */}
        <div className="flex border-b bg-white overflow-x-auto" role="tablist">
          <button
            role="tab"
            aria-selected={activeTab === "ai"}
            onClick={() => setActiveTab("ai")}
            className={`flex-1 whitespace-nowrap px-4 sm:px-6 py-3 text-sm font-medium transition-colors border-b-2 ${
              activeTab === "ai"
                ? "text-slate-900 border-slate-900"
                : "text-slate-500 border-transparent hover:text-slate-700"
            }`}
          >
            From text with AI
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "add"}
            onClick={() => setActiveTab("add")}
            className={`flex-1 whitespace-nowrap px-4 sm:px-6 py-3 text-sm font-medium transition-colors border-b-2 ${
              activeTab === "add"
                ? "text-slate-900 border-slate-900"
                : "text-slate-500 border-transparent hover:text-slate-700"
            }`}
          >
            One card
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "import"}
            onClick={() => setActiveTab("import")}
            className={`flex-1 whitespace-nowrap px-4 sm:px-6 py-3 text-sm font-medium transition-colors border-b-2 ${
              activeTab === "import"
                ? "text-slate-900 border-slate-900"
                : "text-slate-500 border-transparent hover:text-slate-700"
            }`}
          >
            Spreadsheet / CSV
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {activeTab === "ai" ? (
            <>
            {importMsg && (
              <div role="status" className="mb-4 rounded-md bg-green-50 text-green-700 p-3 text-sm font-medium">
                {importMsg}
              </div>
            )}
            <AiImportPanel
              lang={lang}
              onDone={(msg) => {
                setImportMsg(msg);
                setTimeout(() => {
                  router.refresh();
                  onClose();
                }, 1500);
              }}
            />
            </>
          ) : activeTab === "add" ? (
            <form onSubmit={submit} className="grid gap-4">
              {message && (
                <div className="rounded bg-green-50 text-green-700 px-3 py-2 text-sm">
                  {message}
                </div>
              )}
              {error && (
                <div className="rounded bg-red-50 text-red-700 px-3 py-2 text-sm">
                  {error}
                </div>
              )}
              <div className="grid gap-1.5">
                <label className="text-sm font-medium text-slate-700">
                  Term / expression
                </label>
                <input
                  className="rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400 text-base sm:text-sm"
                  dir={lang === "ar" ? "rtl" : "ltr"}
                  placeholder={`e.g., ${PLACEHOLDERS[lang]?.term || PLACEHOLDERS.es.term}`}
                  value={front}
                  onChange={(e) => setFront(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="grid gap-1.5">
                <label className="text-sm font-medium text-slate-700">
                  Your translation / gloss
                </label>
                <input
                  className="rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400"
                  placeholder={`e.g., ${PLACEHOLDERS[lang]?.translation || PLACEHOLDERS.es.translation}`}
                  value={back}
                  onChange={(e) => setBack(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <label className="text-sm font-medium text-slate-700">
                  Deck(s)
                </label>
                <div className="space-y-2">
                  {loadingDecks ? (
                    <div className="text-sm text-slate-500">Loading decks...</div>
                  ) : (
                    <>
                      {decks.map((deck) => (
                        <label
                          key={deck.id}
                          className="flex items-center gap-2 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedDeckIds.includes(deck.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedDeckIds(prev => [...prev, deck.id]);
                              } else {
                                setSelectedDeckIds(prev => prev.filter(id => id !== deck.id));
                              }
                            }}
                            className="rounded border-slate-300 text-slate-600 focus:ring-slate-400"
                          />
                          <span className="text-sm">{deck.name}</span>
                        </label>
                      ))}
                      {showNewDeckInput ? (
                        <div className="flex gap-2 items-center">
                          <input
                            type="text"
                            value={newDeckName}
                            onChange={(e) => setNewDeckName(e.target.value)}
                            placeholder="New deck name"
                            className="flex-1 rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400 text-sm"
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddNewDeck();
                              } else if (e.key === "Escape") {
                                setShowNewDeckInput(false);
                                setNewDeckName("");
                              }
                            }}
                          />
                          <button
                            type="button"
                            onClick={handleAddNewDeck}
                            className="px-3 py-1.5 text-sm bg-slate-900 text-white rounded-md hover:bg-slate-800"
                          >
                            Create
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowNewDeckInput(false);
                              setNewDeckName("");
                            }}
                            className="px-3 py-1.5 text-sm border border-slate-300 rounded-md hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowNewDeckInput(true)}
                          className="flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900 font-medium"
                        >
                          <Plus className="w-4 h-4" />
                          Create new deck
                        </button>
                      )}
                    </>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Select one or more decks for this card. Leave empty to add without a deck.
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-4 border-t">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center rounded-md bg-slate-900 text-white px-4 py-2 text-sm font-medium shadow hover:bg-slate-800 disabled:opacity-60"
                  disabled={submitting}
                >
                  {submitting ? "Adding…" : "Add card"}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={submitImport} className="grid gap-5">
              {importMsg && (
                <div className="rounded-md bg-green-50 text-green-700 p-3 text-sm font-medium">
                  {importMsg}
                </div>
              )}
              {importErr && (
                <div className="rounded-md bg-red-50 text-red-700 p-3 text-sm font-medium">
                  {importErr}
                </div>
              )}

              {/* Options Bar */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-sm font-medium text-slate-700">Deck Name</label>
                  <input
                    className="w-full mt-1 rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400 text-sm"
                    value={importDeck}
                    onChange={(e) => setImportDeck(e.target.value)}
                    placeholder="e.g., B1 Egyptian Arabic - Maintenance"
                  />
                </div>

                <div>
                  <label className="text-sm font-medium text-slate-700">Section Filtering</label>
                  <select
                    className="w-full mt-1 rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400 text-sm"
                    value={parseMode}
                    onChange={(e) => {
                      const m = e.target.value as "vocab_only" | "all";
                      setParseMode(m);
                      if (rawContent) handleContentChange(rawContent, m);
                    }}
                  >
                    <option value="vocab_only">Vocab Section Only (Stops before Exercises)</option>
                    <option value="all">Parse All Sections</option>
                  </select>
                </div>
              </div>

              {/* Input Switcher */}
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

              {/* Input Content Area */}
              {inputTab === "paste" ? (
                <div className="grid gap-1.5">
                  <label className="text-sm font-medium text-slate-700">Paste Table / CSV / TSV Text</label>
                  <textarea
                    className="min-h-[140px] rounded-md border-slate-300 shadow-sm focus:border-slate-400 focus:ring-slate-400 font-mono text-xs"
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

              {/* Live Preview Table */}
              {parsedCards.length > 0 && (
                <div className="grid gap-3 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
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

                  <div className="max-h-[280px] overflow-y-auto border border-slate-200 rounded-lg shadow-inner divide-y divide-slate-100 bg-slate-50">
                    {parsedCards.map((card, idx) => (
                      <div key={idx} className={`p-2.5 flex items-center gap-3 transition-colors ${card.selected ? "bg-white" : "bg-slate-50 opacity-60"}`}>
                        <input
                          type="checkbox"
                          checked={card.selected}
                          onChange={() => toggleCardSelection(idx)}
                          className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-400 cursor-pointer"
                        />
                        <div className="grid sm:grid-cols-2 gap-2 flex-1">
                          <input
                            className="w-full text-xs font-semibold text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-slate-400 focus:bg-white rounded px-2 py-1 transition"
                            dir={lang === "ar" ? "rtl" : "ltr"}
                            value={card.front}
                            onChange={(e) => updateCardText(idx, "front", e.target.value)}
                          />
                          <input
                            className="w-full text-xs text-slate-700 bg-transparent border border-transparent hover:border-slate-300 focus:border-slate-400 focus:bg-white rounded px-2 py-1 transition"
                            value={card.back}
                            onChange={(e) => updateCardText(idx, "back", e.target.value)}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Submit Buttons */}
              <div className="flex items-center justify-between pt-4 border-t">
                <span className="text-xs text-slate-500">
                  {parsedCards.length > 0 ? `${selectedCount} cards selected for deck "${importDeck || "Untitled"}"` : "Ready to parse"}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center rounded-md bg-slate-900 text-white px-4 py-2 text-sm font-medium shadow hover:bg-slate-800 disabled:opacity-50 transition"
                    disabled={importing || selectedCount === 0}
                  >
                    {importing ? "Importing Flashcards…" : `Import ${selectedCount} Flashcards`}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}


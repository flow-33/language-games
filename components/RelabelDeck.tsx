"use client";

import { useState } from "react";
import { withBasePath } from "@/lib/basePath";

export function RelabelDeck({ decks }: { decks: { id: string; name: string; lang: string }[] }) {
  const [deckId, setDeckId] = useState(decks[0]?.id || "");
  const [lang, setLang] = useState("ar");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setMsg(null); setErr(null);
    if (!deckId) { setErr("Choose a deck"); return; }
    setBusy(true);
    try {
      const r = await fetch(withBasePath("/api/decks/relabel"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deckId, lang }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error || "Failed");
      setMsg("Deck updated");
    } catch (e: any) {
      setErr(e?.message || "Error");
    } finally { setBusy(false); }
  }

  return (
    <div className="grid gap-2 rounded-md border p-3">
      <div className="text-sm font-medium">Relabel deck language</div>
      {msg && <div className="text-xs text-green-700">{msg}</div>}
      {err && <div className="text-xs text-red-700">{err}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <select className="rounded border-slate-300" value={deckId} onChange={(e) => setDeckId(e.target.value)}>
          {decks.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.lang})</option>)}
        </select>
        <select className="rounded border-slate-300" value={lang} onChange={(e) => setLang(e.target.value)}>
          <option value="es">Spanish</option>
          <option value="ar">Arabic</option>
          <option value="hi">Hindi</option>
          <option value="zh">Chinese</option>
          <option value="fr">French</option>
        </select>
        <button className="rounded bg-slate-900 px-3 py-1.5 text-white text-sm" onClick={submit} disabled={busy}>{busy ? "Updating…" : "Update"}</button>
      </div>
    </div>
  );
}



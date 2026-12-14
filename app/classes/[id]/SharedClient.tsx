"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Folder as FolderIcon, ChevronDown, Plus, Trash2, Pencil, Copy, X, Check } from "lucide-react";
import { withBasePath } from "@/lib/basePath";
import { langLabel } from "@/lib/langs";
import { PosBadge } from "@/components/PosBadge";
import { POS_TYPES } from "@/lib/vocab-format";

type SharedCard = {
  id: string;
  front: string;
  back: string;
  pos: string | null;
  pronunciation: string | null;
  notes: string | null;
  example: string | null;
  exampleTranslation: string | null;
  mastery?: number;
  repCount?: number;
  due?: string;
};
type SharedDeck = { id: string; name: string; cards: SharedCard[] };
type SharedFolder = {
  id: string;
  name: string;
  path: string;
  parentId: string | null;
  permission: "view" | "edit";
  showProgress: boolean;
  decks: SharedDeck[];
};
type Payload = {
  id: string;
  inMyDecks: string[];
  lang: string;
  label: string | null;
  myRole: "student" | "teacher";
  owner: { name: string | null; email: string } | null;
  folders: SharedFolder[];
};

const input = "w-full rounded-lg border-slate-300 text-base sm:text-sm shadow-sm focus:border-slate-400 focus:ring-slate-400";
const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium min-h-[40px] disabled:opacity-50";

export function SharedClient({ connectionId }: { connectionId: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [openDecks, setOpenDecks] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    const res = await fetch(withBasePath(`/api/shared/${connectionId}`), { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) setError(json?.error || "Could not load shared folders");
    else setData(json);
  }, [connectionId]);

  useEffect(() => {
    load();
  }, [load]);

  async function call(method: string, body?: unknown, query = "") {
    setError(null);
    setNotice(null);
    const res = await fetch(withBasePath(`/api/shared/${connectionId}${query}`), {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json?.error || "Something went wrong");
      return null;
    }
    await load();
    return json;
  }

  if (error && !data) {
    return (
      <div className="grid gap-3">
        <BackLink />
        <p role="alert" className="text-sm text-red-700">{error}</p>
      </div>
    );
  }
  if (!data) return <p className="text-sm text-slate-500">Loading…</p>;

  const ownerName = data.owner?.name || data.owner?.email || "them";
  const rtl = data.lang === "ar";

  return (
    <div className="grid gap-4">
      <BackLink />
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">Shared by {ownerName}</h2>
        <p className="text-sm text-slate-500">
          {langLabel(data.lang)} · you are their {data.myRole}. You see only the folders {ownerName} chose to share.
        </p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 text-red-700 px-3 py-2 text-sm">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-green-50 text-green-700 px-3 py-2 text-sm">{notice}</p>}

      {data.folders.length === 0 && (
        <p className="text-sm text-slate-500">Nothing is shared with you yet.</p>
      )}

      {data.folders.map((f) => (
        <section key={f.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-semibold text-slate-900 min-w-0">
              <FolderIcon className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="truncate">{f.path}</span>
            </h3>
            <span className="text-[11px] rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
              {f.permission === "edit" ? "You can add & edit cards" : "View only"}
              {f.showProgress ? " · progress visible" : ""}
            </span>
          </div>

          {f.decks.length === 0 && <p className="text-sm text-slate-500 mt-2">No decks in this folder.</p>}

          <ul className="mt-3 grid gap-2">
            {f.decks.map((d) => {
              const open = openDecks[d.id] ?? f.decks.length === 1;
              const avg =
                f.showProgress && d.cards.length
                  ? Math.round((d.cards.reduce((s, c) => s + (c.mastery ?? 0), 0) / d.cards.length) * 100)
                  : null;
              return (
                <li key={d.id} className="rounded-xl border border-slate-200">
                  <button
                    className="w-full flex items-center justify-between gap-2 px-3 py-3 text-left"
                    aria-expanded={open}
                    onClick={() => setOpenDecks((s) => ({ ...s, [d.id]: !open }))}
                  >
                    <span className="font-medium text-slate-800 truncate">{d.name}</span>
                    <span className="flex items-center gap-2 text-xs text-slate-500 shrink-0">
                      {d.cards.length} cards{avg !== null ? ` · ${avg}% mastered` : ""}
                      <ChevronDown className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} />
                    </span>
                  </button>
                  {open && (
                    <div className="border-t border-slate-100 px-3 pb-3">
                      <div className="flex flex-wrap gap-2 py-2">
                        {data.inMyDecks.includes(d.id) ? (
                          <Link
                            href={`/practice?lang=${data.lang}`}
                            className={`${btn} border border-emerald-200 bg-emerald-50 text-emerald-800`}
                          >
                            <Check className="w-4 h-4" /> In your decks · Practise
                          </Link>
                        ) : (
                          <button
                            className={`${btn} bg-slate-900 text-white hover:bg-slate-800`}
                            onClick={async () => {
                              const r = await call("POST", { action: "copyDeck", deckId: d.id });
                              if (r)
                                setNotice(
                                  `Added "${r.name}" (${r.copied ?? d.cards.length} cards) to your folder "${r.folder ?? `${ownerName} classes`}". New cards and corrections from ${ownerName} appear there automatically; your progress stays yours.`
                                );
                            }}
                          >
                            <Copy className="w-4 h-4" /> Practise this deck
                          </button>
                        )}
                      </div>
                      <ul className="divide-y divide-slate-100">
                        {d.cards.map((c) => (
                          <CardRow
                            key={c.id}
                            c={c}
                            rtl={rtl}
                            canEdit={f.permission === "edit"}
                            showProgress={f.showProgress}
                            onSave={(patch) => call("PATCH", { id: c.id, ...patch })}
                            onDelete={() => call("DELETE", undefined, `?cardId=${c.id}`)}
                          />
                        ))}
                      </ul>
                      {f.permission === "edit" && (
                        <AddCardForm rtl={rtl} onAdd={(card) => call("POST", { action: "addCard", deckId: d.id, ...card })} />
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {f.permission === "edit" && <AddDeckForm onAdd={(name) => call("POST", { action: "addDeck", folderId: f.id, name })} />}
        </section>
      ))}
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/classes" className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900 w-fit">
      <ArrowLeft className="w-4 h-4" /> Classes &amp; sharing
    </Link>
  );
}

function CardRow({
  c,
  rtl,
  canEdit,
  showProgress,
  onSave,
  onDelete,
}: {
  c: SharedCard;
  rtl: boolean;
  canEdit: boolean;
  showProgress: boolean;
  onSave: (patch: Partial<SharedCard>) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(false);
  const [front, setFront] = useState(c.front);
  const [back, setBack] = useState(c.back);
  const [confirm, setConfirm] = useState(false);

  if (editing) {
    return (
      <li className="py-2 grid gap-2">
        <input className={input} dir={rtl ? "rtl" : "ltr"} value={front} onChange={(e) => setFront(e.target.value)} aria-label="Term" />
        <input className={input} value={back} onChange={(e) => setBack(e.target.value)} aria-label="Translation" />
        <div className="flex gap-2">
          <button
            className={`${btn} bg-slate-900 text-white`}
            onClick={async () => {
              if (await onSave({ front, back })) setEditing(false);
            }}
          >
            <Check className="w-4 h-4" /> Save
          </button>
          <button className={`${btn} border border-slate-200`} onClick={() => setEditing(false)}>Cancel</button>
        </div>
      </li>
    );
  }

  return (
    <li className="py-2 flex items-start justify-between gap-3">
      <div className="min-w-0 grid gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900" dir={rtl ? "rtl" : undefined}>{c.front}</span>
          <PosBadge pos={c.pos} />
          {c.pronunciation && <span className="text-xs text-slate-500 italic">{c.pronunciation}</span>}
        </div>
        <div className="text-sm text-slate-700">{c.back}</div>
        {c.notes && <div className="text-xs text-slate-500">{c.notes}</div>}
        {c.example && (
          <div className="text-xs text-slate-500">
            <span dir={rtl ? "rtl" : undefined}>{c.example}</span>
            {c.exampleTranslation ? ` · ${c.exampleTranslation}` : ""}
          </div>
        )}
        {showProgress && typeof c.mastery === "number" && (
          <div className="flex items-center gap-2 mt-1" aria-label={`Mastery ${Math.round(c.mastery * 100)}%`}>
            <div className="h-1.5 w-24 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-emerald-500" style={{ width: `${Math.round(c.mastery * 100)}%` }} />
            </div>
            <span className="text-[11px] text-slate-500">{c.repCount ?? 0} reviews</span>
          </div>
        )}
      </div>
      {canEdit && (
        <div className="flex gap-1 shrink-0">
          {confirm ? (
            <>
              <button className={`${btn} bg-red-600 text-white`} onClick={onDelete}>Delete</button>
              <button className={`${btn} border border-slate-200`} onClick={() => setConfirm(false)} aria-label="Keep card"><X className="w-4 h-4" /></button>
            </>
          ) : (
            <>
              <button className={`${btn} border border-slate-200`} onClick={() => setEditing(true)} aria-label={`Edit ${c.front}`}><Pencil className="w-4 h-4" /></button>
              <button className={`${btn} border border-slate-200`} onClick={() => setConfirm(true)} aria-label={`Delete ${c.front}`}><Trash2 className="w-4 h-4" /></button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function AddCardForm({ rtl, onAdd }: { rtl: boolean; onAdd: (c: { front: string; back: string; pos?: string }) => Promise<unknown> }) {
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [pos, setPos] = useState("");
  return (
    <form
      className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto] rounded-lg bg-slate-50 p-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!front.trim() || !back.trim()) return;
        if (await onAdd({ front: front.trim(), back: back.trim(), ...(pos ? { pos } : {}) })) {
          setFront("");
          setBack("");
        }
      }}
    >
      <input className={input} dir={rtl ? "rtl" : "ltr"} placeholder="Term" value={front} onChange={(e) => setFront(e.target.value)} aria-label="New term" />
      <input className={input} placeholder="Translation" value={back} onChange={(e) => setBack(e.target.value)} aria-label="New translation" />
      <select className={input} value={pos} onChange={(e) => setPos(e.target.value)} aria-label="Type">
        <option value="">Type…</option>
        {POS_TYPES.map((p) => (
          <option key={p} value={p}>{p}</option>
        ))}
      </select>
      <button className={`${btn} bg-slate-900 text-white`} type="submit"><Plus className="w-4 h-4" /> Add card</button>
    </form>
  );
}

function AddDeckForm({ onAdd }: { onAdd: (name: string) => Promise<unknown> }) {
  const [name, setName] = useState("");
  return (
    <form
      className="mt-3 flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (name.trim() && (await onAdd(name.trim()))) setName("");
      }}
    >
      <input className={input} placeholder="New deck (lesson) in this folder" value={name} onChange={(e) => setName(e.target.value)} aria-label="New deck name" />
      <button className={`${btn} border border-slate-200 bg-white shrink-0`} type="submit"><Plus className="w-4 h-4" /> Add deck</button>
    </form>
  );
}

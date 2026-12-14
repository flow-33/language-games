"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Folder as FolderIcon,
  FolderPlus,
  Pencil,
  Trash2,
  UserPlus,
  Mail,
  Copy,
  Check,
  Send,
  X,
  ChevronRight,
  GraduationCap,
  School,
  Eye,
  Share2,
} from "lucide-react";
import { withBasePath } from "@/lib/basePath";
import { LANGS, langLabel } from "@/lib/langs";

type Folder = {
  id: string;
  name: string;
  lang: string;
  parentId: string | null;
  path: string;
  decks: { id: string; name: string }[];
};

type Deck = { id: string; name: string; lang: string; folderId: string | null; cardCount: number };

type Share = { folderId: string; permission: "view" | "edit"; showProgress: boolean };

type Connection = {
  id: string;
  status: "pending" | "active";
  myRole: "student" | "teacher";
  lang: string;
  label: string | null;
  inviteEmail: string;
  iAmInviter: boolean;
  other: { name: string | null; email: string } | null;
  inviteUrl: string | null;
  emailedAt: string | null;
  expiresAt: string | null;
  expired: boolean;
  myShares: Share[];
  sharedWithMeCount: number;
};

type Incoming = {
  id: string;
  lang: string;
  myRole: "student" | "teacher";
  from: { name: string | null; email: string } | null;
};

const btn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50 min-h-[40px]";
const btnPrimary = `${btn} bg-slate-900 text-white hover:bg-slate-800`;
const btnGhost = `${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`;
const card = "rounded-2xl bg-white p-4 sm:p-5 shadow-sm ring-1 ring-slate-100";
const input =
  "w-full rounded-lg border-slate-300 text-base sm:text-sm shadow-sm focus:border-slate-400 focus:ring-slate-400";

async function api(path: string, init?: RequestInit) {
  const res = await fetch(withBasePath(path), {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Something went wrong");
  return data;
}

function personName(c: Connection) {
  return c.other?.name || c.label || c.inviteEmail;
}

export function ClassesClient({ lang, me }: { lang: string; me: { name: string | null; email: string } }) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [incoming, setIncoming] = useState<Incoming[]>([]);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const [f, d, c] = await Promise.all([
        api(`/api/folders`),
        api(`/api/decks?lang=${lang}`),
        api(`/api/connections`),
      ]);
      setFolders(f);
      setDecks(d);
      setConnections(c.connections);
      setIncoming(c.incoming);
      setEmailEnabled(c.emailEnabled);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    reload();
  }, [reload]);

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (ok) setNotice(ok);
      await reload();
    } catch (e: any) {
      setError(e.message);
    }
  }

  const langFolders = folders.filter((f) => f.lang === lang);

  return (
    <div className="grid gap-5">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">Classes &amp; sharing</h2>
        <p className="text-sm text-slate-500 mt-1">
          Group your decks into folders (for example &ldquo;Adam classes&rdquo;), connect with your
          teachers or students, and choose exactly which folders each person can see.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 text-red-700 px-3 py-2 text-sm flex justify-between gap-2">
          <span>{error}</span>
          <button onClick={() => setError(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-lg bg-green-50 text-green-700 px-3 py-2 text-sm flex justify-between gap-2">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      {incoming.length > 0 && (
        <section className={`${card} ring-blue-200 bg-blue-50/40`} aria-labelledby="incoming-h">
          <h3 id="incoming-h" className="font-semibold text-slate-900 mb-3">Invitations for you</h3>
          <ul className="grid gap-3">
            {incoming.map((inv) => (
              <li key={inv.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm">
                  <span className="font-medium">{inv.from?.name || inv.from?.email || "Someone"}</span>{" "}
                  wants you as their {inv.myRole} for {langLabel(inv.lang)}.
                </div>
                <div className="flex gap-2">
                  <button
                    className={btnPrimary}
                    onClick={() =>
                      run(
                        () => api("/api/connections", { method: "PATCH", body: JSON.stringify({ id: inv.id, action: "accept" }) }),
                        "Connected."
                      )
                    }
                  >
                    <Check className="w-4 h-4" /> Accept
                  </button>
                  <button
                    className={btnGhost}
                    onClick={() =>
                      run(() => api("/api/connections", { method: "PATCH", body: JSON.stringify({ id: inv.id, action: "decline" }) }))
                    }
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {connections.some((c) => c.status === "active" && c.sharedWithMeCount > 0) && (
        <section className={card} aria-labelledby="shared-h">
          <h3 id="shared-h" className="font-semibold text-slate-900 mb-2">Shared with you</h3>
          <ul className="grid gap-2">
            {connections
              .filter((c) => c.status === "active" && c.sharedWithMeCount > 0)
              .map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/classes/${c.id}?lang=${c.lang}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-3 hover:bg-slate-50"
                  >
                    <span className="min-w-0">
                      <span className="font-medium text-slate-900">{personName(c)}</span>
                      <span className="block text-xs text-slate-500">
                        {langLabel(c.lang)} · {c.sharedWithMeCount} folder{c.sharedWithMeCount === 1 ? "" : "s"} · you are their {c.myRole}
                      </span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      )}

      <FoldersSection
        lang={lang}
        folders={langFolders}
        decks={decks}
        run={run}
        loading={loading}
      />

      <ConnectionsSection
        lang={lang}
        me={me}
        folders={folders}
        connections={connections}
        emailEnabled={emailEnabled}
        run={run}
        setNotice={setNotice}
        setError={setError}
        loading={loading}
      />
    </div>
  );
}

/* ---------------- Folders ---------------- */

function FoldersSection({
  lang,
  folders,
  decks,
  run,
  loading,
}: {
  lang: string;
  folders: Folder[];
  decks: Deck[];
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<void>;
  loading: boolean;
}) {
  const [newName, setNewName] = useState("");
  const [newParent, setNewParent] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const sorted = useMemo(() => [...folders].sort((a, b) => a.path.localeCompare(b.path)), [folders]);
  const depth = (f: Folder) => f.path.split(" / ").length - 1;
  const unfiled = decks.filter((d) => !d.folderId);

  return (
    <section className={card} aria-labelledby="folders-h">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <h3 id="folders-h" className="font-semibold text-slate-900">
          My {langLabel(lang)} folders
        </h3>
        <span className="text-xs text-slate-500">Sharing a folder also shares its subfolders.</span>
      </div>

      <form
        className="grid gap-2 sm:grid-cols-[1fr_auto_auto] mb-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!newName.trim()) return;
          run(
            () =>
              api("/api/folders", {
                method: "POST",
                body: JSON.stringify({ name: newName.trim(), lang, parentId: newParent || null }),
              }),
            `Folder "${newName.trim()}" created.`
          ).then(() => setNewName(""));
        }}
      >
        <label className="sr-only" htmlFor="new-folder">New folder name</label>
        <input
          id="new-folder"
          className={input}
          placeholder="New folder, e.g. Adam classes"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <label className="sr-only" htmlFor="new-folder-parent">Inside</label>
        <select id="new-folder-parent" className={input} value={newParent} onChange={(e) => setNewParent(e.target.value)}>
          <option value="">Top level</option>
          {sorted.map((f) => (
            <option key={f.id} value={f.id}>Inside: {f.path}</option>
          ))}
        </select>
        <button className={btnPrimary} type="submit">
          <FolderPlus className="w-4 h-4" /> Add folder
        </button>
      </form>

      {loading ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : sorted.length === 0 ? (
        <p className="text-sm text-slate-500">
          No folders yet for {langLabel(lang)}. Create one above, then move decks into it.
        </p>
      ) : (
        <ul className="grid gap-2">
          {sorted.map((f) => (
            <li
              key={f.id}
              className="rounded-xl border border-slate-200 p-3"
              style={{ marginInlineStart: `${Math.min(depth(f), 4) * 16}px` }}
            >
              <div className="flex flex-wrap items-center gap-2 justify-between">
                {editingId === f.id ? (
                  <form
                    className="flex gap-2 flex-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(() =>
                        api("/api/folders", { method: "PATCH", body: JSON.stringify({ id: f.id, name: editName }) })
                      ).then(() => setEditingId(null));
                    }}
                  >
                    <input className={input} value={editName} onChange={(e) => setEditName(e.target.value)} autoFocus aria-label="Folder name" />
                    <button className={btnPrimary} type="submit" aria-label="Save name"><Check className="w-4 h-4" /></button>
                    <button className={btnGhost} type="button" onClick={() => setEditingId(null)} aria-label="Cancel"><X className="w-4 h-4" /></button>
                  </form>
                ) : (
                  <div className="flex items-center gap-2 font-medium text-slate-900 min-w-0">
                    <FolderIcon className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="truncate">{f.name}</span>
                    <span className="text-xs text-slate-400 font-normal">{f.decks.length} deck{f.decks.length === 1 ? "" : "s"}</span>
                  </div>
                )}
                {editingId !== f.id && (
                  <div className="flex gap-1">
                    <button
                      className={btnGhost}
                      onClick={() => {
                        setEditingId(f.id);
                        setEditName(f.name);
                      }}
                      aria-label={`Rename ${f.name}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    {confirmDelete === f.id ? (
                      <>
                        <button
                          className={`${btn} bg-red-600 text-white hover:bg-red-700`}
                          onClick={() => run(() => api(`/api/folders?id=${f.id}`, { method: "DELETE" }), "Folder deleted. Its decks were kept.")}
                        >
                          Delete folder
                        </button>
                        <button className={btnGhost} onClick={() => setConfirmDelete(null)}>Keep</button>
                      </>
                    ) : (
                      <button className={btnGhost} onClick={() => setConfirmDelete(f.id)} aria-label={`Delete ${f.name}`}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
              {confirmDelete === f.id && (
                <p className="text-xs text-red-700 mt-2">
                  Subfolders are deleted too. Decks and cards inside are kept and become unfiled.
                </p>
              )}

              <ul className="mt-2 flex flex-wrap gap-1.5">
                {f.decks.map((d) => (
                  <li key={d.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 pl-3 pr-1 py-1 text-xs text-slate-700">
                    {d.name}
                    <button
                      className="rounded-full p-1 hover:bg-slate-200"
                      aria-label={`Take ${d.name} out of ${f.name}`}
                      onClick={() => run(() => api("/api/decks", { method: "PATCH", body: JSON.stringify({ id: d.id, folderId: null }) }))}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </li>
                ))}
              </ul>

              {decks.filter((d) => d.folderId !== f.id).length > 0 && (
                <div className="mt-2">
                  <label className="sr-only" htmlFor={`add-deck-${f.id}`}>Add a deck to {f.name}</label>
                  <select
                    id={`add-deck-${f.id}`}
                    className={`${input} sm:max-w-xs`}
                    value=""
                    onChange={(e) => {
                      const id = e.target.value;
                      if (id) run(() => api("/api/decks", { method: "PATCH", body: JSON.stringify({ id, folderId: f.id }) }));
                    }}
                  >
                    <option value="">+ Move a deck here…</option>
                    {decks
                      .filter((d) => d.folderId !== f.id)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                          {d.folderId ? " (in another folder)" : ""}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {unfiled.length > 0 && sorted.length > 0 && (
        <p className="text-xs text-slate-500 mt-3">
          {unfiled.length} deck{unfiled.length === 1 ? " is" : "s are"} not in a folder and can&apos;t be shared yet.
        </p>
      )}
    </section>
  );
}

/* ---------------- Connections ---------------- */

function ConnectionsSection({
  lang,
  me,
  folders,
  connections,
  emailEnabled,
  run,
  setNotice,
  setError,
  loading,
}: {
  lang: string;
  me: { name: string | null; email: string };
  folders: Folder[];
  connections: Connection[];
  emailEnabled: boolean;
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<void>;
  setNotice: (s: string | null) => void;
  setError: (s: string | null) => void;
  loading: boolean;
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [myRole, setMyRole] = useState<"student" | "teacher">("student");
  const [inviteLang, setInviteLang] = useState(lang);
  const [makeFolder, setMakeFolder] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => setInviteLang(lang), [lang]);

  async function createInvite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api("/api/connections", {
        method: "POST",
        body: JSON.stringify({ email, label: name || undefined, lang: inviteLang, myRole }),
      });
      if (makeFolder && name.trim()) {
        const folderName = `${name.trim()} classes`;
        const existing = folders.find((f) => f.lang === inviteLang && !f.parentId && f.name === folderName);
        const folder = existing ?? (await api("/api/folders", {
          method: "POST",
          body: JSON.stringify({ name: folderName, lang: inviteLang }),
        }));
        await api(`/api/connections/${created.id}/shares`, {
          method: "PUT",
          body: JSON.stringify({ folderId: folder.id, permission: "view", showProgress: false }),
        });
      }
      setEmail("");
      setName("");
      await run(async () => {}, "Invitation created. Nothing has been sent yet: use Copy link, Email, or Send below.");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const shown = connections.filter((c) => c.lang === lang);
  const otherLangs = connections.length - shown.length;

  return (
    <section className={card} aria-labelledby="conn-h">
      <h3 id="conn-h" className="font-semibold text-slate-900 mb-3">Teachers &amp; students</h3>

      <form onSubmit={createInvite} className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:p-4 mb-4">
        <div className="text-sm font-medium text-slate-800 flex items-center gap-2">
          <UserPlus className="w-4 h-4" /> Invite someone
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-slate-600" htmlFor="inv-name">Their name</label>
            <input id="inv-name" className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Adam" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600" htmlFor="inv-email">Their email</label>
            <input
              id="inv-email"
              type="email"
              required
              inputMode="email"
              autoComplete="off"
              className={input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teacher@example.com"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600" htmlFor="inv-role">They are my…</label>
            <select id="inv-role" className={input} value={myRole} onChange={(e) => setMyRole(e.target.value as any)}>
              <option value="student">Teacher (I&apos;m the student)</option>
              <option value="teacher">Student (I&apos;m the teacher)</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600" htmlFor="inv-lang">Language</label>
            <select id="inv-lang" className={input} value={inviteLang} onChange={(e) => setInviteLang(e.target.value)}>
              {LANGS.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>
          </div>
        </div>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5 rounded" checked={makeFolder} onChange={(e) => setMakeFolder(e.target.checked)} />
          <span>
            Create a folder &ldquo;{name.trim() || "Name"} classes&rdquo; and share it with them
          </span>
        </label>
        <div>
          <button className={btnPrimary} type="submit" disabled={busy}>
            <UserPlus className="w-4 h-4" /> {busy ? "Creating…" : "Create invitation"}
          </button>
          <p className="text-xs text-slate-500 mt-1.5">Nothing is sent until you choose how to send it.</p>
        </div>
      </form>

      {loading ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-slate-500">
          No {langLabel(lang)} teachers or students yet.
          {otherLangs > 0 ? ` You have ${otherLangs} in other languages; switch language to see them.` : ""}
        </p>
      ) : (
        <ul className="grid gap-3">
          {shown.map((c) => (
            <ConnectionCard
              key={c.id}
              c={c}
              me={me}
              folders={folders.filter((f) => f.lang === c.lang)}
              emailEnabled={emailEnabled}
              run={run}
              setNotice={setNotice}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function ConnectionCard({
  c,
  me,
  folders,
  emailEnabled,
  run,
  setNotice,
}: {
  c: Connection;
  me: { name: string | null; email: string };
  folders: Folder[];
  emailEnabled: boolean;
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<void>;
  setNotice: (s: string | null) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmSend, setConfirmSend] = useState(false);
  const theirRole = c.myRole === "student" ? "Teacher" : "Student";
  const sorted = [...folders].sort((a, b) => a.path.localeCompare(b.path));
  const shareFor = (id: string) => c.myShares.find((s) => s.folderId === id);
  const sharedByParent = (f: Folder): boolean => {
    let parent = folders.find((x) => x.id === f.parentId);
    while (parent) {
      if (shareFor(parent.id)) return true;
      parent = folders.find((x) => x.id === parent!.parentId);
    }
    return false;
  };

  const mailto = c.inviteUrl
    ? `mailto:${encodeURIComponent(c.inviteEmail)}?subject=${encodeURIComponent(
        `${me.name || me.email} invited you to Language Games`
      )}&body=${encodeURIComponent(
        `Hi${c.label ? ` ${c.label}` : ""},\n\nI'd like to connect with you on Language Games so you can see the ${langLabel(
          c.lang
        )} lessons I share with you.\n\nAccept here (you can create a free account with this email address):\n${c.inviteUrl}\n\nThanks!`
      )}`
    : null;

  function setShare(folderId: string, next: Share | null) {
    if (!next) {
      return run(() => api(`/api/connections/${c.id}/shares?folderId=${folderId}`, { method: "DELETE" }));
    }
    return run(() =>
      api(`/api/connections/${c.id}/shares`, {
        method: "PUT",
        body: JSON.stringify(next),
      })
    );
  }

  return (
    <li className="rounded-xl border border-slate-200 p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-medium text-slate-900">
            {c.myRole === "student" ? <School className="w-4 h-4 text-indigo-500" /> : <GraduationCap className="w-4 h-4 text-emerald-600" />}
            <span className="truncate">{personName(c)}</span>
            <span className="text-[11px] rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{theirRole}</span>
            {c.status === "pending" &&
              (c.expired ? (
                <span className="text-[11px] rounded-full bg-red-100 px-2 py-0.5 text-red-800">Invitation expired</span>
              ) : (
                <span className="text-[11px] rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">Invitation pending</span>
              ))}
          </div>
          <div className="text-xs text-slate-500 truncate">{c.other?.email || c.inviteEmail}</div>
        </div>
        <div className="flex gap-2">
          {c.status === "active" && c.sharedWithMeCount > 0 && (
            <Link href={`/classes/${c.id}?lang=${c.lang}`} className={btnGhost}>
              <Eye className="w-4 h-4" /> What they share ({c.sharedWithMeCount}) <ChevronRight className="w-4 h-4" />
            </Link>
          )}
        </div>
      </div>

      {c.status === "pending" && c.iAmInviter && c.expired && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="text-xs text-slate-500">This link expired after 30 days. Make a new one to send again.</p>
          <button
            className={btnPrimary}
            onClick={() =>
              run(
                () => api("/api/connections", { method: "PATCH", body: JSON.stringify({ id: c.id, action: "renew" }) }),
                "New invitation link ready. It works for 30 days."
              )
            }
          >
            Make a new link
          </button>
        </div>
      )}

      {c.status === "pending" && c.iAmInviter && c.inviteUrl && !c.expired && (
        <div className="mt-3 grid gap-2">
          <p className="text-xs text-slate-500">
            Send this invitation yourself. When they accept, they see only the folders ticked below.
            {c.expiresAt && ` The link works until ${new Date(c.expiresAt).toLocaleDateString()}.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              className={btnGhost}
              onClick={async () => {
                await navigator.clipboard.writeText(c.inviteUrl!);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? "Copied" : "Copy link"}
            </button>
            {mailto && (
              <a className={btnGhost} href={mailto}>
                <Mail className="w-4 h-4" /> Email from my mail app
              </a>
            )}
            {emailEnabled &&
              (confirmSend ? (
                <>
                  <button
                    className={btnPrimary}
                    onClick={() =>
                      run(() => api(`/api/connections/${c.id}/send`, { method: "POST" }), `Invitation emailed to ${c.inviteEmail}.`).then(
                        () => setConfirmSend(false)
                      )
                    }
                  >
                    <Send className="w-4 h-4" /> Send to {c.inviteEmail}
                  </button>
                  <button className={btnGhost} onClick={() => setConfirmSend(false)}>Cancel</button>
                </>
              ) : (
                <button className={btnGhost} onClick={() => setConfirmSend(true)}>
                  <Send className="w-4 h-4" /> {c.emailedAt ? "Send again" : "Send from Language Games"}
                </button>
              ))}
          </div>
        </div>
      )}

      <div className="mt-3">
        <div className="text-sm font-medium text-slate-800 flex items-center gap-1.5 mb-1.5">
          <Share2 className="w-4 h-4" /> Folders I share with {c.other?.name || c.label || "them"}
        </div>
        {sorted.length === 0 ? (
          <p className="text-xs text-slate-500">You have no {langLabel(c.lang)} folders yet. Create one above.</p>
        ) : (
          <ul className="grid gap-1.5">
            {sorted.map((f) => {
              const s = shareFor(f.id);
              const inherited = !s && sharedByParent(f);
              const depth = f.path.split(" / ").length - 1;
              return (
                <li
                  key={f.id}
                  className="flex flex-col sm:flex-row sm:items-center gap-2 justify-between rounded-lg bg-slate-50 px-3 py-2"
                  style={{ marginInlineStart: `${Math.min(depth, 4) * 12}px` }}
                >
                  <label className="flex items-center gap-2 text-sm min-h-[32px]">
                    <input
                      type="checkbox"
                      className="rounded h-5 w-5"
                      checked={Boolean(s) || inherited}
                      disabled={inherited}
                      onChange={(e) =>
                        setShare(f.id, e.target.checked ? { folderId: f.id, permission: "view", showProgress: false } : null)
                      }
                    />
                    <span className={inherited ? "text-slate-500" : "text-slate-800"}>{f.name}</span>
                    {inherited && <span className="text-[11px] text-slate-400">(shared with its parent)</span>}
                  </label>
                  {s && (
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 sm:justify-end">
                      <label className="flex items-center gap-1.5">
                        <span className="sr-only">Permission for {f.name}</span>
                        <select
                          className="rounded-md border-slate-300 text-sm py-1"
                          value={s.permission}
                          onChange={(e) => setShare(f.id, { ...s, permission: e.target.value as any })}
                        >
                          <option value="view">Can view</option>
                          <option value="edit">Can add &amp; edit cards</option>
                        </select>
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          className="rounded h-4 w-4"
                          checked={s.showProgress}
                          onChange={(e) => setShare(f.id, { ...s, showProgress: e.target.checked })}
                        />
                        Show my progress
                      </label>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mt-3 flex justify-end">
        {confirmEnd ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-600">
              {c.status === "pending" ? "Cancel this invitation?" : "Disconnect? They lose access to everything you shared."}
            </span>
            <button
              className={`${btn} bg-red-600 text-white hover:bg-red-700`}
              onClick={() =>
                run(() => api("/api/connections", { method: "PATCH", body: JSON.stringify({ id: c.id, action: "revoke" }) }))
              }
            >
              {c.status === "pending" ? "Cancel invitation" : "Disconnect"}
            </button>
            <button className={btnGhost} onClick={() => setConfirmEnd(false)}>Keep</button>
          </div>
        ) : (
          <button className="text-xs text-slate-500 hover:text-red-600 underline underline-offset-2 min-h-[32px]" onClick={() => setConfirmEnd(true)}>
            {c.status === "pending" ? "Cancel invitation" : "Disconnect"}
          </button>
        )}
      </div>
    </li>
  );
}

import crypto from "crypto";
import { prisma } from "@/lib/db";
import type { AuthUser } from "@/lib/auth";

export type ConnectionRole = "student" | "teacher";
export type Permission = "view" | "edit";

export const INVITE_TTL_DAYS = 30;

export function newInviteExpiry(): Date {
  return new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/** When an invitation link stops working. Older invitations without a date count from creation. */
export function inviteExpiresAt(conn: { expiresAt: Date | null; createdAt: Date }): Date {
  return conn.expiresAt ?? new Date(conn.createdAt.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
}

export function isInviteExpired(conn: { expiresAt: Date | null; createdAt: Date; status: string }): boolean {
  return conn.status === "pending" && inviteExpiresAt(conn).getTime() < Date.now();
}

export function newInviteToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

/** The role the given user plays in a connection, or null if they are not part of it. */
export function roleIn(
  conn: { studentId: string | null; teacherId: string | null },
  userId: string
): ConnectionRole | null {
  if (conn.studentId === userId) return "student";
  if (conn.teacherId === userId) return "teacher";
  return null;
}

/** The id of the other person in an active connection. */
export function otherPartyId(
  conn: { studentId: string | null; teacherId: string | null },
  userId: string
): string | null {
  if (conn.studentId === userId) return conn.teacherId;
  if (conn.teacherId === userId) return conn.studentId;
  return null;
}

export async function getActiveConnectionFor(connectionId: string, user: AuthUser) {
  const conn = await prisma.connection.findUnique({ where: { id: connectionId } });
  if (!conn || conn.status !== "active") return null;
  if (!roleIn(conn, user.id)) return null;
  return conn;
}

type FolderRow = { id: string; parentId: string | null; name: string; lang: string; userId: string };

/** Build "Parent / Child" paths for a list of folders. */
export function folderPaths(folders: { id: string; parentId: string | null; name: string }[]) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const cache = new Map<string, string>();
  function path(id: string, guard = 0): string {
    if (cache.has(id)) return cache.get(id)!;
    const f = byId.get(id);
    if (!f) return "";
    const p = f.parentId && guard < 20 ? path(f.parentId, guard + 1) : "";
    const full = p ? `${p} / ${f.name}` : f.name;
    cache.set(id, full);
    return full;
  }
  const out = new Map<string, string>();
  for (const f of folders) out.set(f.id, path(f.id));
  return out;
}

/** All descendants of the given folder ids (inclusive), within one owner's folders. */
export function expandDescendants(rootIds: string[], allFolders: { id: string; parentId: string | null }[]) {
  const children = new Map<string, string[]>();
  for (const f of allFolders) {
    if (!f.parentId) continue;
    const list = children.get(f.parentId) ?? [];
    list.push(f.id);
    children.set(f.parentId, list);
  }
  const seen = new Set<string>();
  const stack = [...rootIds];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const c of children.get(id) ?? []) stack.push(c);
  }
  return seen;
}

export type SharedAccess = {
  ownerId: string;
  lang: string;
  /** Folder id -> effective permission (a share on a parent applies to all subfolders). */
  folders: Map<string, { permission: Permission; showProgress: boolean }>;
  /** Top-level shared folder ids (the ones explicitly shared). */
  roots: string[];
  allFolders: FolderRow[];
};

/**
 * What the viewer can see over a connection: the folders the other person shared with them,
 * with subfolders included, limited to the connection's language.
 */
export async function getSharedAccess(connectionId: string, viewer: AuthUser): Promise<SharedAccess | null> {
  const conn = await getActiveConnectionFor(connectionId, viewer);
  if (!conn) return null;
  const ownerId = otherPartyId(conn, viewer.id);
  if (!ownerId) return null;

  const shares = await prisma.folderShare.findMany({
    where: { connectionId: conn.id, folder: { userId: ownerId, lang: conn.lang } },
  });
  const allFolders = await prisma.folder.findMany({
    where: { userId: ownerId, lang: conn.lang },
    select: { id: true, parentId: true, name: true, lang: true, userId: true },
    orderBy: { name: "asc" },
  });

  const folders = new Map<string, { permission: Permission; showProgress: boolean }>();
  for (const share of shares) {
    for (const id of expandDescendants([share.folderId], allFolders)) {
      const prev = folders.get(id);
      const permission: Permission =
        prev?.permission === "edit" || share.permission === "edit" ? "edit" : "view";
      folders.set(id, { permission, showProgress: Boolean(prev?.showProgress || share.showProgress) });
    }
  }
  const sharedIds = new Set(shares.map((s) => s.folderId));
  // A root is a shared folder whose parent is not itself visible.
  const roots = allFolders
    .filter((f) => sharedIds.has(f.id) && !(f.parentId && folders.has(f.parentId)))
    .map((f) => f.id);

  return { ownerId, lang: conn.lang, folders, roots, allFolders };
}

/** Check the viewer may edit a deck of the other person over this connection. */
export async function canEditDeck(access: SharedAccess, deckId: string) {
  const deck = await prisma.deck.findFirst({
    where: { id: deckId, userId: access.ownerId, lang: access.lang },
    select: { id: true, folderId: true, lang: true },
  });
  if (!deck || !deck.folderId) return null;
  const perm = access.folders.get(deck.folderId);
  if (!perm || perm.permission !== "edit") return null;
  return deck;
}

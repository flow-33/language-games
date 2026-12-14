import { prisma } from "@/lib/db";
import type { AuthUser } from "@/lib/auth";
import { getSharedAccess } from "@/lib/sharing";

// A "linked deck" is my practice copy of a deck someone shared with me. My copy has its own
// progress; new cards and corrections from the original are pulled in here. Nothing is deleted:
// cards removed from the original stay in my copy with their progress.

const lastSync = new Map<string, number>();
const MIN_INTERVAL_MS = 30 * 1000;

const DETAIL_FIELDS = ["back", "pos", "pronunciation", "notes", "example", "exampleTranslation"] as const;

export async function syncLinkedDecks(user: AuthUser, opts: { force?: boolean } = {}) {
  const now = Date.now();
  if (!opts.force && now - (lastSync.get(user.id) ?? 0) < MIN_INTERVAL_MS) return;
  lastSync.set(user.id, now);

  const linked = await prisma.deck.findMany({
    where: { userId: user.id, sourceDeckId: { not: null }, sourceConnectionId: { not: null } },
    select: { id: true, lang: true, sourceDeckId: true, sourceConnectionId: true },
  });
  if (linked.length === 0) return;

  const accessByConn = new Map<string, Awaited<ReturnType<typeof getSharedAccess>>>();
  for (const deck of linked) {
    try {
      const connId = deck.sourceConnectionId!;
      if (!accessByConn.has(connId)) accessByConn.set(connId, await getSharedAccess(connId, user));
      const access = accessByConn.get(connId);
      if (!access) continue; // disconnected: keep my copy as it is

      const source = await prisma.deck.findFirst({
        where: { id: deck.sourceDeckId!, userId: access.ownerId, lang: access.lang },
        select: { folderId: true, cards: true },
      });
      if (!source?.folderId || !access.folders.has(source.folderId)) continue; // no longer shared

      const mine = await prisma.card.findMany({ where: { deckId: deck.id, userId: user.id } });
      const byFront = new Map(mine.map((c) => [c.front, c]));
      for (const c of source.cards) {
        const existing = byFront.get(c.front);
        if (!existing) {
          await prisma.card.create({
            data: {
              userId: user.id,
              lang: deck.lang,
              deckId: deck.id,
              front: c.front,
              back: c.back,
              pos: c.pos,
              pronunciation: c.pronunciation,
              notes: c.notes,
              example: c.example,
              exampleTranslation: c.exampleTranslation,
              tags: c.tags,
            },
          });
          continue;
        }
        const changes: Record<string, string | null> = {};
        for (const f of DETAIL_FIELDS) if (c[f] !== existing[f]) changes[f] = c[f];
        if (Object.keys(changes).length) {
          await prisma.card.update({ where: { id: existing.id }, data: changes });
        }
      }
    } catch (err) {
      console.error("[linked-decks] sync failed for deck", deck.id, err);
    }
  }
}

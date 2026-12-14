import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { canEditDeck, folderPaths, getActiveConnectionFor, getSharedAccess, roleIn } from "@/lib/sharing";
import { NextResponse } from "next/server";
import { syncLinkedDecks } from "@/lib/linked-decks";
import { z } from "zod";

export const dynamic = "force-dynamic";

const cardFields = {
  front: z.string().trim().min(1),
  back: z.string().trim().min(1),
  pos: z.string().trim().max(40).nullable().optional(),
  pronunciation: z.string().trim().max(200).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  example: z.string().trim().max(500).nullable().optional(),
  exampleTranslation: z.string().trim().max(500).nullable().optional(),
};

const postSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("addCard"), deckId: z.string().min(1), ...cardFields }),
  z.object({ action: z.literal("addDeck"), folderId: z.string().min(1), name: z.string().trim().min(1).max(120) }),
  z.object({ action: z.literal("copyDeck"), deckId: z.string().min(1) }),
]);

const patchSchema = z.object({
  id: z.string().min(1),
  front: cardFields.front.optional(),
  back: cardFields.back.optional(),
  pos: cardFields.pos,
  pronunciation: cardFields.pronunciation,
  notes: cardFields.notes,
  example: cardFields.example,
  exampleTranslation: cardFields.exampleTranslation,
});

// GET: everything the other person shared with me over this connection.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const conn = await getActiveConnectionFor(params.id, user);
  const access = conn ? await getSharedAccess(params.id, user) : null;
  if (!conn || !access) return NextResponse.json({ error: "Connection not found" }, { status: 404 });

  const owner = await prisma.user.findUnique({
    where: { id: access.ownerId },
    select: { name: true, email: true },
  });
  const visibleIds = Array.from(access.folders.keys());
  const decks = await prisma.deck.findMany({
    where: { userId: access.ownerId, lang: access.lang, folderId: { in: visibleIds } },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      folderId: true,
      cards: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          front: true,
          back: true,
          pos: true,
          pronunciation: true,
          notes: true,
          example: true,
          exampleTranslation: true,
          mastery: true,
          repCount: true,
          due: true,
          updatedAt: true,
        },
      },
    },
  });

  const visibleFolders = access.allFolders.filter((f) => access.folders.has(f.id));
  const paths = folderPaths(visibleFolders);

  const folders = visibleFolders.map((f) => {
    const perm = access.folders.get(f.id)!;
    return {
      id: f.id,
      name: f.name,
      parentId: f.parentId && access.folders.has(f.parentId) ? f.parentId : null,
      path: paths.get(f.id) ?? f.name,
      permission: perm.permission,
      showProgress: perm.showProgress,
      decks: decks
        .filter((d) => d.folderId === f.id)
        .map((d) => ({
          id: d.id,
          name: d.name,
          cards: d.cards.map((c) => ({
            id: c.id,
            front: c.front,
            back: c.back,
            pos: c.pos,
            pronunciation: c.pronunciation,
            notes: c.notes,
            example: c.example,
            exampleTranslation: c.exampleTranslation,
            ...(perm.showProgress
              ? { mastery: c.mastery, repCount: c.repCount, due: c.due.toISOString() }
              : {}),
          })),
        })),
    };
  });

  const mine = await prisma.deck.findMany({
    where: { userId: user.id, sourceDeckId: { in: decks.map((d) => d.id) } },
    select: { sourceDeckId: true },
  });

  return NextResponse.json({
    id: conn.id,
    inMyDecks: mine.map((d) => d.sourceDeckId),
    lang: conn.lang,
    label: conn.label,
    myRole: roleIn(conn, user.id),
    owner,
    folders: folders.sort((a, b) => a.path.localeCompare(b.path)),
  });
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await getSharedAccess(params.id, user);
  if (!access) return NextResponse.json({ error: "Connection not found" }, { status: 404 });

  const parsed = postSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid request" }, { status: 400 });
  }
  const body = parsed.data;

  try {
    if (body.action === "addCard") {
      const deck = await canEditDeck(access, body.deckId);
      if (!deck) return NextResponse.json({ error: "You can only view this deck." }, { status: 403 });
      const { action: _a, deckId, ...fields } = body;
      const card = await prisma.card.create({
        data: { ...fields, userId: access.ownerId, lang: access.lang, deckId, tags: JSON.stringify([]) },
      });
      return NextResponse.json(card, { status: 201 });
    }

    if (body.action === "addDeck") {
      const perm = access.folders.get(body.folderId);
      if (!perm || perm.permission !== "edit") {
        return NextResponse.json({ error: "You can only view this folder." }, { status: 403 });
      }
      const deck = await prisma.deck.create({
        data: { userId: access.ownerId, lang: access.lang, name: body.name, folderId: body.folderId },
      });
      return NextResponse.json(deck, { status: 201 });
    }

    // copyDeck: add a practice copy of a shared deck to my account. It stays linked to the original,
    // so new cards and corrections show up; my progress is my own.
    const source = await prisma.deck.findFirst({
      where: { id: body.deckId, userId: access.ownerId, lang: access.lang },
      select: { id: true, name: true, folderId: true },
    });
    if (!source || !source.folderId || !access.folders.has(source.folderId)) {
      return NextResponse.json({ error: "Deck not found" }, { status: 404 });
    }
    const already = await prisma.deck.findFirst({
      where: { userId: user.id, sourceDeckId: source.id },
      select: { id: true, name: true },
    });
    if (already) {
      await syncLinkedDecks(user, { force: true });
      return NextResponse.json({ ok: true, deckId: already.id, name: already.name, already: true });
    }

    const owner = await prisma.user.findUnique({ where: { id: access.ownerId }, select: { name: true, email: true } });
    const ownerName = owner?.name || owner?.email?.split("@")[0] || "Shared";
    const folderName = `${ownerName} classes`;
    const folder =
      (await prisma.folder.findFirst({ where: { userId: user.id, lang: access.lang, name: folderName, parentId: null } })) ??
      (await prisma.folder.create({ data: { userId: user.id, lang: access.lang, name: folderName } }));

    let name = source.name;
    for (let i = 2; await prisma.deck.findFirst({ where: { userId: user.id, name, lang: access.lang } }); i++) {
      name = `${source.name} (${ownerName}${i > 2 ? ` ${i - 1}` : ""})`;
    }
    const deck = await prisma.deck.create({
      data: {
        userId: user.id,
        lang: access.lang,
        name,
        folderId: folder.id,
        sourceDeckId: source.id,
        sourceConnectionId: params.id,
      },
    });
    await syncLinkedDecks(user, { force: true });
    const copied = await prisma.card.count({ where: { deckId: deck.id } });
    return NextResponse.json({ ok: true, deckId: deck.id, name, folder: folderName, copied }, { status: 201 });
  } catch (err: any) {
    if (err?.code === "P2002") {
      return NextResponse.json({ error: "That already exists in this deck." }, { status: 409 });
    }
    console.error("/api/shared POST", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

async function editableCard(access: NonNullable<Awaited<ReturnType<typeof getSharedAccess>>>, id: string) {
  const card = await prisma.card.findFirst({
    where: { id, userId: access.ownerId, lang: access.lang },
    select: { id: true, deckId: true },
  });
  if (!card?.deckId) return null;
  return (await canEditDeck(access, card.deckId)) ? card : null;
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await getSharedAccess(params.id, user);
  if (!access) return NextResponse.json({ error: "Connection not found" }, { status: 404 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Invalid card" }, { status: 400 });
  const { id, ...data } = parsed.data;
  if (!(await editableCard(access, id))) {
    return NextResponse.json({ error: "You can only view this card." }, { status: 403 });
  }
  try {
    const updated = await prisma.card.update({ where: { id }, data });
    return NextResponse.json(updated);
  } catch (err: any) {
    if (err?.code === "P2002") {
      return NextResponse.json({ error: "A card with this front already exists in this deck." }, { status: 409 });
    }
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await getSharedAccess(params.id, user);
  if (!access) return NextResponse.json({ error: "Connection not found" }, { status: 404 });

  const id = new URL(req.url).searchParams.get("cardId");
  if (!id || !(await editableCard(access, id))) {
    return NextResponse.json({ error: "You can only view this card." }, { status: 403 });
  }
  await prisma.card.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}

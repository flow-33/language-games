import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { folderPaths, expandDescendants } from "@/lib/sharing";
import { LANG_CODES } from "@/lib/langs";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const LANG_ENUM = z.enum(LANG_CODES as [string, ...string[]]);

const createSchema = z.object({
  name: z.string().trim().min(1, "Folder name is required").max(120),
  lang: LANG_ENUM,
  parentId: z.string().nullable().optional(),
});

const patchSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120).optional(),
  parentId: z.string().nullable().optional(),
});

// GET /api/folders?lang=ar -> my folders for a language, with paths, decks and shares.
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const lang = new URL(req.url).searchParams.get("lang");
  const folders = await prisma.folder.findMany({
    where: { userId: user.id, ...(lang ? { lang } : {}) },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      lang: true,
      parentId: true,
      decks: { select: { id: true, name: true }, orderBy: { name: "asc" } },
      shares: {
        select: {
          id: true,
          permission: true,
          showProgress: true,
          connection: { select: { id: true, label: true, status: true } },
        },
      },
    },
  });
  const paths = folderPaths(folders);
  return NextResponse.json(
    folders.map((f) => ({ ...f, path: paths.get(f.id) ?? f.name }))
  );
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = createSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid folder" },
      { status: 400 }
    );
  }
  const { name, lang, parentId } = parsed.data;
  if (parentId) {
    const parent = await prisma.folder.findFirst({ where: { id: parentId, userId: user.id } });
    if (!parent) return NextResponse.json({ error: "Parent folder not found" }, { status: 404 });
    if (parent.lang !== lang) {
      return NextResponse.json({ error: "A subfolder must use its parent's language" }, { status: 400 });
    }
  }
  const folder = await prisma.folder.create({
    data: { userId: user.id, name, lang, parentId: parentId || null },
  });
  return NextResponse.json(folder, { status: 201 });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid folder update" }, { status: 400 });
  }
  const { id, name, parentId } = parsed.data;
  const folder = await prisma.folder.findFirst({ where: { id, userId: user.id } });
  if (!folder) return NextResponse.json({ error: "Folder not found" }, { status: 404 });

  if (parentId) {
    if (parentId === id) {
      return NextResponse.json({ error: "A folder cannot contain itself" }, { status: 400 });
    }
    const all = await prisma.folder.findMany({
      where: { userId: user.id },
      select: { id: true, parentId: true, lang: true },
    });
    const parent = all.find((f) => f.id === parentId);
    if (!parent) return NextResponse.json({ error: "Parent folder not found" }, { status: 404 });
    if (parent.lang !== folder.lang) {
      return NextResponse.json({ error: "Folders must share a language" }, { status: 400 });
    }
    // Refuse to move a folder into its own subfolder.
    let cur: string | null = parentId;
    for (let i = 0; cur && i < 50; i++) {
      if (cur === id) {
        return NextResponse.json({ error: "A folder cannot move into its own subfolder" }, { status: 400 });
      }
      cur = all.find((f) => f.id === cur)?.parentId ?? null;
    }
  }

  const updated = await prisma.folder.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name } : {}),
      ...(parentId !== undefined ? { parentId } : {}),
    },
  });
  return NextResponse.json(updated);
}

// DELETE /api/folders?id=... Subfolders are deleted too; their decks and cards are kept (moved out of any folder).
export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Folder ID is required" }, { status: 400 });
  const folder = await prisma.folder.findFirst({ where: { id, userId: user.id } });
  if (!folder) return NextResponse.json({ error: "Folder not found" }, { status: 404 });

  const all = await prisma.folder.findMany({
    where: { userId: user.id },
    select: { id: true, parentId: true },
  });
  const ids = Array.from(expandDescendants([id], all));
  await prisma.$transaction([
    prisma.deck.updateMany({ where: { folderId: { in: ids }, userId: user.id }, data: { folderId: null } }),
    prisma.folder.delete({ where: { id } }),
  ]);
  return NextResponse.json({ ok: true });
}

import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { roleIn } from "@/lib/sharing";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const putSchema = z.object({
  folderId: z.string().min(1),
  permission: z.enum(["view", "edit"]).default("view"),
  showProgress: z.boolean().default(false),
});

async function loadConnection(id: string, userId: string) {
  const conn = await prisma.connection.findUnique({ where: { id } });
  if (!conn || !["pending", "active"].includes(conn.status) || !roleIn(conn, userId)) return null;
  return conn;
}

// PUT: share one of my folders (and its subfolders) over this connection, or change its settings.
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const conn = await loadConnection(params.id, user.id);
  if (!conn) return NextResponse.json({ error: "Connection not found" }, { status: 404 });

  const parsed = putSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Invalid share" }, { status: 400 });
  const { folderId, permission, showProgress } = parsed.data;

  const folder = await prisma.folder.findFirst({ where: { id: folderId, userId: user.id } });
  if (!folder) return NextResponse.json({ error: "Folder not found" }, { status: 404 });
  if (folder.lang !== conn.lang) {
    return NextResponse.json({ error: "This connection is for another language." }, { status: 400 });
  }

  const share = await prisma.folderShare.upsert({
    where: { connection_folder: { connectionId: conn.id, folderId } },
    update: { permission, showProgress },
    create: { connectionId: conn.id, folderId, permission, showProgress },
  });
  return NextResponse.json(share);
}

// DELETE ?folderId=: stop sharing a folder.
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const conn = await loadConnection(params.id, user.id);
  if (!conn) return NextResponse.json({ error: "Connection not found" }, { status: 404 });

  const folderId = new URL(req.url).searchParams.get("folderId");
  if (!folderId) return NextResponse.json({ error: "folderId is required" }, { status: 400 });
  await prisma.folderShare.deleteMany({
    where: { connectionId: conn.id, folderId, folder: { userId: user.id } },
  });
  return NextResponse.json({ ok: true });
}

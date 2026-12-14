import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { canSendEmail } from "@/lib/email";
import { inviteUrl } from "@/lib/invite";
import {
  inviteExpiresAt,
  isInviteExpired,
  newInviteExpiry,
  newInviteToken,
  otherPartyId,
  roleIn,
} from "@/lib/sharing";
import { LANG_CODES } from "@/lib/langs";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  label: z.string().trim().max(80).optional(),
  lang: z.enum(LANG_CODES as [string, ...string[]]),
  myRole: z.enum(["student", "teacher"]),
});

const patchSchema = z.object({
  id: z.string().optional(),
  token: z.string().optional(),
  action: z.enum(["accept", "decline", "revoke", "rename", "renew"]),
  label: z.string().trim().max(80).optional(),
});

// GET: my connections (both roles) and invitations addressed to my email.
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rows = await prisma.connection.findMany({
    where: {
      OR: [
        { studentId: user.id },
        { teacherId: user.id },
        { inviteEmail: user.email.toLowerCase(), status: "pending" },
      ],
      status: { in: ["pending", "active"] },
    },
    orderBy: { createdAt: "desc" },
    include: {
      student: { select: { id: true, name: true, email: true } },
      teacher: { select: { id: true, name: true, email: true } },
      shares: {
        select: {
          folderId: true,
          permission: true,
          showProgress: true,
          folder: { select: { userId: true, name: true } },
        },
      },
    },
  });

  const connections = [];
  const incoming = [];
  for (const c of rows) {
    const myRole = roleIn(c, user.id);
    if (!myRole) {
      // An invitation sent to my email that I haven't answered yet (expired ones are hidden).
      if (isInviteExpired(c)) continue;
      const inviter = c.invitedBy === "student" ? c.student : c.teacher;
      incoming.push({
        id: c.id,
        lang: c.lang,
        invitedBy: c.invitedBy,
        myRole: c.invitedBy === "student" ? "teacher" : "student",
        from: inviter ? { name: inviter.name, email: inviter.email } : null,
        createdAt: c.createdAt,
      });
      continue;
    }
    const otherId = otherPartyId(c, user.id);
    const other = myRole === "student" ? c.teacher : c.student;
    const iAmInviter = c.invitedBy === myRole;
    connections.push({
      id: c.id,
      status: c.status,
      myRole,
      lang: c.lang,
      label: c.label,
      inviteEmail: c.inviteEmail,
      iAmInviter,
      other: other ? { name: other.name, email: other.email } : null,
      inviteUrl: c.status === "pending" && iAmInviter ? inviteUrl(req, c.token) : null,
      expiresAt: c.status === "pending" ? inviteExpiresAt(c).toISOString() : null,
      expired: isInviteExpired(c),
      emailedAt: c.emailedAt,
      acceptedAt: c.acceptedAt,
      createdAt: c.createdAt,
      myShares: c.shares
        .filter((s) => s.folder.userId === user.id)
        .map((s) => ({ folderId: s.folderId, permission: s.permission, showProgress: s.showProgress })),
      sharedWithMeCount: otherId ? c.shares.filter((s) => s.folder.userId === otherId).length : 0,
    });
  }

  return NextResponse.json({ connections, incoming, emailEnabled: canSendEmail() });
}

// POST: create an invitation. Nothing is emailed here; the person chooses how to send it.
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = createSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid invitation" }, { status: 400 });
  }
  const email = parsed.data.email.toLowerCase();
  const { lang, myRole } = parsed.data;
  if (email === user.email.toLowerCase()) {
    return NextResponse.json({ error: "You can't invite yourself." }, { status: 400 });
  }

  const roleField = myRole === "student" ? "studentId" : "teacherId";
  const existing = await prisma.connection.findFirst({
    where: { [roleField]: user.id, inviteEmail: email, lang, status: { in: ["pending", "active"] } },
  });
  if (existing) {
    return NextResponse.json(
      { error: "You already have an invitation or connection with this person for this language." },
      { status: 409 }
    );
  }

  const conn = await prisma.connection.create({
    data: {
      [roleField]: user.id,
      invitedBy: myRole,
      inviteEmail: email,
      label: parsed.data.label || null,
      lang,
      token: newInviteToken(),
      expiresAt: newInviteExpiry(),
    },
  });
  return NextResponse.json({ id: conn.id, inviteUrl: inviteUrl(req, conn.token) }, { status: 201 });
}

// PATCH: accept / decline an invitation, revoke a connection, or rename it.
export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success || (!parsed.data.id && !parsed.data.token)) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { id, token, action, label } = parsed.data;
  const conn = token
    ? await prisma.connection.findUnique({ where: { token } })
    : await prisma.connection.findUnique({ where: { id: id! } });
  if (!conn) return NextResponse.json({ error: "Invitation not found" }, { status: 404 });

  const myRole = roleIn(conn, user.id);
  const addressedToMe = conn.inviteEmail === user.email.toLowerCase();

  if (action === "accept" || action === "decline") {
    if (conn.status !== "pending") {
      return NextResponse.json({ error: "This invitation is no longer open." }, { status: 409 });
    }
    if (myRole) {
      return NextResponse.json({ error: "You sent this invitation; the other person accepts it." }, { status: 400 });
    }
    if (isInviteExpired(conn)) {
      return NextResponse.json(
        { error: "This invitation has expired. Ask for a new link." },
        { status: 410 }
      );
    }
    // The invitation link itself is proof enough; without it, the account email must match.
    if (!token && !addressedToMe) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }
    if (action === "decline") {
      await prisma.connection.update({ where: { id: conn.id }, data: { status: "declined" } });
      return NextResponse.json({ ok: true });
    }
    const field = conn.invitedBy === "student" ? "teacherId" : "studentId";
    const updated = await prisma.connection.update({
      where: { id: conn.id },
      data: { [field]: user.id, status: "active", acceptedAt: new Date() },
    });
    return NextResponse.json({ ok: true, id: updated.id });
  }

  if (!myRole) return NextResponse.json({ error: "Connection not found" }, { status: 404 });

  if (action === "revoke") {
    await prisma.$transaction([
      prisma.folderShare.deleteMany({ where: { connectionId: conn.id } }),
      prisma.connection.update({ where: { id: conn.id }, data: { status: "revoked" } }),
    ]);
    return NextResponse.json({ ok: true });
  }

  if (action === "renew") {
    // A fresh link and another 30 days; the old link stops working.
    if (conn.status !== "pending" || conn.invitedBy !== myRole) {
      return NextResponse.json({ error: "Only an open invitation you sent can be renewed." }, { status: 400 });
    }
    const updated = await prisma.connection.update({
      where: { id: conn.id },
      data: { token: newInviteToken(), expiresAt: newInviteExpiry() },
    });
    return NextResponse.json({ ok: true, inviteUrl: inviteUrl(req, updated.token) });
  }

  // rename
  await prisma.connection.update({ where: { id: conn.id }, data: { label: label || null } });
  return NextResponse.json({ ok: true });
}

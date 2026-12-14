import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { sendEmail, canSendEmail } from "@/lib/email";
import { inviteMessage, inviteUrl } from "@/lib/invite";
import { isInviteExpired, roleIn } from "@/lib/sharing";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// POST: email the invitation from the app. Only the inviter can do this, and only on a click.
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canSendEmail()) {
    return NextResponse.json({ error: "Email sending is not set up on this server." }, { status: 501 });
  }

  const conn = await prisma.connection.findUnique({ where: { id: params.id } });
  if (!conn || conn.status !== "pending" || roleIn(conn, user.id) !== conn.invitedBy) {
    return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
  }
  if (isInviteExpired(conn)) {
    return NextResponse.json({ error: "This invitation has expired. Make a new link first." }, { status: 410 });
  }

  const { subject, text } = inviteMessage({
    inviterName: user.name || user.email,
    invitedBy: conn.invitedBy as "student" | "teacher",
    lang: conn.lang,
    url: inviteUrl(req, conn.token),
  });
  const result = await sendEmail({ to: conn.inviteEmail, subject, text, replyTo: user.email });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });

  await prisma.connection.update({ where: { id: conn.id }, data: { emailedAt: new Date() } });
  return NextResponse.json({ ok: true });
}

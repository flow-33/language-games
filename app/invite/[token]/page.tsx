import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { langLabel } from "@/lib/langs";
import { AcceptInvite } from "./AcceptInvite";
import { isInviteExpired } from "@/lib/sharing";

export const dynamic = "force-dynamic";

export default async function InvitePage({ params }: { params: { token: string } }) {
  const conn = await prisma.connection.findUnique({
    where: { token: params.token },
    include: {
      student: { select: { id: true, name: true, email: true } },
      teacher: { select: { id: true, name: true, email: true } },
    },
  });
  const user = await getCurrentUser();

  const box = "mx-auto max-w-md rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-4";

  if (conn && isInviteExpired(conn)) {
    return (
      <div className={box}>
        <h1 className="text-lg font-bold">This invitation has expired</h1>
        <p className="text-sm text-slate-600">
          Invitation links work for 30 days. Ask the person who invited you to send a new link.
        </p>
      </div>
    );
  }

  if (!conn || conn.status !== "pending") {
    return (
      <div className={box}>
        <h1 className="text-lg font-bold">This invitation is no longer open</h1>
        <p className="text-sm text-slate-600">
          It may have been accepted already or cancelled. Ask the person who invited you to send a new one.
        </p>
        <Link className="text-sm font-medium text-blue-600" href="/">Go to Language Games</Link>
      </div>
    );
  }

  const inviter = conn.invitedBy === "student" ? conn.student : conn.teacher;
  const myRole = conn.invitedBy === "student" ? "teacher" : "student";
  const inviterName = inviter?.name || inviter?.email || "Someone";
  const next = encodeURIComponent(`/invite/${params.token}`);

  return (
    <div className={box}>
      <h1 className="text-lg font-bold text-slate-900">
        {inviterName} invited you to be their {myRole}
      </h1>
      <p className="text-sm text-slate-600">
        Language: <strong>{langLabel(conn.lang)}</strong>. Once you accept, you&apos;ll see the lesson folders{" "}
        {inviterName} chooses to share with you, and you can share folders back.
      </p>
      {!user ? (
        <div className="grid gap-2">
          <p className="text-sm text-slate-600">
            This invitation was sent to <strong>{conn.inviteEmail}</strong>.
          </p>
          <Link
            className="inline-flex justify-center rounded-lg bg-slate-900 text-white px-4 py-3 text-sm font-medium"
            href={`/login?tab=register&email=${encodeURIComponent(conn.inviteEmail)}&next=${next}`}
          >
            Create my free account
          </Link>
          <Link
            className="inline-flex justify-center rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium"
            href={`/login?email=${encodeURIComponent(conn.inviteEmail)}&next=${next}`}
          >
            I already have an account
          </Link>
        </div>
      ) : user.id === inviter?.id ? (
        <p className="text-sm text-slate-600">
          This is your own invitation. Send the link to {conn.inviteEmail}; they accept it from their account.
        </p>
      ) : (
        <AcceptInvite token={params.token} signedInAs={user.email} invitedEmail={conn.inviteEmail} />
      )}
    </div>
  );
}

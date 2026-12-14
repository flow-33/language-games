import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { sendVerificationEmail } from "@/lib/account-emails";
import { emailLimits, hit, retryAfter, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// POST: (re)send the confirmation email to the signed-in account.
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
  if (dbUser?.emailVerifiedAt) return NextResponse.json({ ok: true, alreadyVerified: true });

  const limits = emailLimits(req, "verify", user.email);
  const wait = retryAfter(limits);
  if (wait > 0) return tooMany(wait);
  hit(limits);

  const result = await sendVerificationEmail(req, user);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });
  return NextResponse.json({ ok: true });
}

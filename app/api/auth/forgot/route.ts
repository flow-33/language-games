import { NextResponse } from "next/server";
import { z } from "zod";
import { canSendEmail } from "@/lib/email";
import { sendResetEmail } from "@/lib/account-emails";
import { emailLimits, hit, retryAfter, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({ email: z.string().trim().email("Please enter a valid email address") });

// POST { email }: email a reset link. Always answers the same way, so it can't reveal who has an account.
export async function POST(req: Request) {
  if (!canSendEmail()) {
    return NextResponse.json(
      { error: "Password reset by email isn't set up yet. Ask the app owner to reset it for you." },
      { status: 501 }
    );
  }
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid email" }, { status: 400 });
  }
  const email = parsed.data.email.toLowerCase();
  const limits = emailLimits(req, "reset", email);
  const wait = retryAfter(limits);
  if (wait > 0) return tooMany(wait);
  hit(limits);

  const result = await sendResetEmail(req, email);
  if (!result.ok) console.error("[auth/forgot] email failed:", result.error);
  return NextResponse.json({ ok: true });
}

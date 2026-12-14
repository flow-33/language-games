import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import { sendVerificationEmail } from "@/lib/account-emails";
import { emailLimits, hit, retryAfter, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
  name: z.string().trim().max(80).optional(),
});

export async function POST(req: Request) {
  try {
    const json = await req.json().catch(() => ({}));
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || "Invalid input";
      return NextResponse.json({ error: firstIssue }, { status: 400 });
    }

    const email = parsed.data.email.toLowerCase();
    const limits = emailLimits(req, "register");
    const wait = retryAfter(limits);
    if (wait > 0) return tooMany(wait);
    hit(limits);
    const passwordHash = hashPassword(parsed.data.password);
    const name = parsed.data.name?.trim() || undefined;

    const existing = await prisma.user.findUnique({ where: { email } });

    if (existing) {
      if (existing.passwordHash !== null) {
        return NextResponse.json(
          {
            error:
              "An account with this email already exists. Please sign in.",
          },
          { status: 409 }
        );
      }

      const claimedUser = await prisma.user.update({
        where: { id: existing.id },
        data: {
          passwordHash,
          ...(name ? { name } : {}),
        },
        select: { id: true, email: true, name: true },
      });

      await createSession(claimedUser.id);
      return NextResponse.json({ user: claimedUser, claimed: true }, { status: 200 });
    }

    const createdUser = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name: name || email.split("@")[0],
      },
      select: { id: true, email: true, name: true },
    });

    await createSession(createdUser.id);
    // Best effort: confirm the address when email sending is set up.
    await sendVerificationEmail(req, createdUser).catch(() => null);
    return NextResponse.json({ user: createdUser, claimed: false }, { status: 201 });
  } catch (err) {
    console.error("[auth/register] Error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

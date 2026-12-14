import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { createSession, verifyPassword } from "@/lib/auth";
import { hit, loginLimits, reset, retryAfter, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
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
    const limits = loginLimits(req, email);
    const wait = retryAfter(limits);
    if (wait > 0) return tooMany(wait);

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      hit(limits);
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    if (!user.passwordHash) {
      return NextResponse.json(
        {
          needsPasswordSetup: true,
          error:
            "This account hasn't set a password yet. Use 'Create / Claim Account' to choose your password.",
        },
        { status: 409 }
      );
    }

    const valid = verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      hit(limits);
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    reset([`login:email:${email}`]);
    await createSession(user.id);
    return NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name },
    });
  } catch (err) {
    console.error("[auth/login] Error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

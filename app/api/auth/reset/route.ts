import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import { consumeAccountToken } from "@/lib/account-tokens";

export const dynamic = "force-dynamic";

const schema = z.object({
  token: z.string().min(10),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

// POST { token, password }: set a new password, sign out every other device, sign in here.
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid request" }, { status: 400 });
  }
  const userId = await consumeAccountToken(parsed.data.token, "reset");
  if (!userId) {
    return NextResponse.json(
      { error: "This reset link has expired or was already used. Ask for a new one." },
      { status: 410 }
    );
  }
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      // Opening the emailed link proves the address works.
      data: { passwordHash: hashPassword(parsed.data.password), emailVerifiedAt: new Date() },
    }),
    prisma.session.deleteMany({ where: { userId } }),
  ]);
  await createSession(userId);
  return NextResponse.json({ ok: true });
}

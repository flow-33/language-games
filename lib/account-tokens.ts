import crypto from "crypto";
import { prisma } from "@/lib/db";

export type AccountTokenKind = "reset" | "verify";

const TTL_MS: Record<AccountTokenKind, number> = {
  reset: 60 * 60 * 1000, // 1 hour
  verify: 7 * 24 * 60 * 60 * 1000, // 7 days
};

function hash(raw: string) {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

/** Make a one-time link token. Older unused tokens of the same kind stop working. */
export async function createAccountToken(userId: string, kind: AccountTokenKind): Promise<string> {
  const raw = crypto.randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId, kind, usedAt: null } }),
    prisma.authToken.create({
      data: { userId, kind, tokenHash: hash(raw), expiresAt: new Date(Date.now() + TTL_MS[kind]) },
    }),
  ]);
  return raw;
}

/** Look a token up without using it (to show a form). */
export async function peekAccountToken(raw: string, kind: AccountTokenKind) {
  const t = await prisma.authToken.findUnique({ where: { tokenHash: hash(raw) } });
  if (!t || t.kind !== kind || t.usedAt || t.expiresAt < new Date()) return null;
  return t;
}

/** Use a token once. Returns the user id, or null if it is unknown, used or expired. */
export async function consumeAccountToken(raw: string, kind: AccountTokenKind): Promise<string | null> {
  const t = await peekAccountToken(raw, kind);
  if (!t) return null;
  const res = await prisma.authToken.updateMany({
    where: { id: t.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  return res.count === 1 ? t.userId : null;
}

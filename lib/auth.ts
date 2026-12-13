import crypto from "crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { BASE_PATH } from "@/lib/basePath";

export const SESSION_COOKIE_NAME = "lg_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export type AuthUser = {
  id: string;
  email: string;
  name: string | null;
};

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, derivedBuf);
}

function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

function shouldUseSecureCookie(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.RAILWAY_ENVIRONMENT ||
      process.env.RAILWAY_PROJECT_ID ||
      process.env.COOKIE_SECURE === "true"
  );
}

export function isAiAllowedForUser(email: string): boolean {
  const allowedRaw = process.env.AI_ALLOWED_EMAILS?.trim();
  if (!allowedRaw) return true;
  const normalized = email.trim().toLowerCase();
  return allowedRaw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(normalized);
}

function getEncryptionKey(): Buffer {
  const secret =
    process.env.SETTINGS_ENCRYPTION_KEY ||
    process.env.DATABASE_URL ||
    "lg-local-fallback-key";
  return crypto.createHash("sha256").update(secret, "utf8").digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString(
    "hex"
  )}`;
}

export function decryptSecret(stored: string): string {
  if (!stored.startsWith("enc:v1:")) return stored;
  const parts = stored.split(":");
  if (parts.length !== 5) {
    throw new Error("Invalid encrypted secret format");
  }
  const [, , ivHex, tagHex, cipherHex] = parts;
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(ivHex, "hex")
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function toSafeUserProfile(user: {
  id: string;
  email: string;
  name: string | null;
  ttsPreference: string | null;
  azureSpeechKey: string | null;
  azureRegion: string | null;
}) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    ttsPreference: (user.ttsPreference as "browser" | "local" | "azure" | null) ?? null,
    azureRegion: user.azureRegion ?? null,
    hasAzureKey: Boolean(user.azureSpeechKey && user.azureRegion),
    aiEnabled: isAiAllowedForUser(user.email),
    serverAzureAvailable: Boolean(
      process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION
    ),
  };
}

export async function createSession(userId: string): Promise<void> {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.session.create({
    data: {
      tokenHash,
      userId,
      expiresAt,
    },
  });

  cookies().set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    path: BASE_PATH || "/",
    secure: shouldUseSecureCookie(),
    expires: expiresAt,
  });
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    const rawToken = cookies().get(SESSION_COOKIE_NAME)?.value;
    if (!rawToken) return null;

    const tokenHash = hashToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: { id: true, email: true, name: true },
        },
      },
    });

    if (!session) return null;
    if (session.expiresAt <= new Date()) {
      await prisma.session
        .deleteMany({ where: { id: session.id } })
        .catch(() => {});
      return null;
    }

    return session.user;
  } catch {
    return null;
  }
}

export async function deleteCurrentSession(): Promise<void> {
  try {
    const rawToken = cookies().get(SESSION_COOKIE_NAME)?.value;
    if (rawToken) {
      const tokenHash = hashToken(rawToken);
      await prisma.session.deleteMany({ where: { tokenHash } });
    }
  } finally {
    cookies().set(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      path: BASE_PATH || "/",
      secure: shouldUseSecureCookie(),
      maxAge: 0,
    });
  }
}

function getPeriodKey(periodType: "day" | "month"): string {
  const iso = new Date().toISOString();
  return periodType === "day" ? iso.slice(0, 10) : iso.slice(0, 7);
}

export async function checkAndIncrementQuota(opts: {
  userId: string;
  kind: string;
  amount?: number;
  userLimit: number;
  globalLimit?: number;
  periodType: "day" | "month";
}): Promise<{ allowed: boolean; remaining: number; limit: number }> {
  const amount = opts.amount ?? 1;
  const periodKey = getPeriodKey(opts.periodType);

  if (opts.globalLimit !== undefined) {
    const agg = await prisma.aiUsage.aggregate({
      where: { kind: opts.kind, periodKey },
      _sum: { count: true },
    });
    const globalUsed = agg._sum.count ?? 0;
    if (globalUsed + amount > opts.globalLimit) {
      return { allowed: false, remaining: 0, limit: opts.userLimit };
    }
  }

  const existing = await prisma.aiUsage.findUnique({
    where: {
      user_kind_period: {
        userId: opts.userId,
        kind: opts.kind,
        periodKey,
      },
    },
  });

  const userUsed = existing?.count ?? 0;
  if (userUsed + amount > opts.userLimit) {
    return {
      allowed: false,
      remaining: Math.max(0, opts.userLimit - userUsed),
      limit: opts.userLimit,
    };
  }

  await prisma.aiUsage.upsert({
    where: {
      user_kind_period: {
        userId: opts.userId,
        kind: opts.kind,
        periodKey,
      },
    },
    update: { count: { increment: amount } },
    create: {
      userId: opts.userId,
      kind: opts.kind,
      periodKey,
      count: amount,
    },
  });

  return {
    allowed: true,
    remaining: Math.max(0, opts.userLimit - (userUsed + amount)),
    limit: opts.userLimit,
  };
}

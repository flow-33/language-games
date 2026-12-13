import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  getCurrentUser,
  checkAndIncrementQuota,
  decryptSecret,
} from "@/lib/auth";
import crypto from "crypto";
import fs from "fs";
import path from "path";

export const dynamic = "force-dynamic";

const TTS_SERVICE_URL = process.env.TTS_SERVICE_URL || "http://localhost:8001";
const IS_HOSTED = Boolean(
  process.env.VERCEL ||
    process.env.RAILWAY_ENVIRONMENT ||
    process.env.RAILWAY_PROJECT_ID
);
const AUDIO_CACHE_DIR = process.env.DATA_DIR
  ? path.join(process.env.DATA_DIR, "audio_cache")
  : process.env.VERCEL
  ? path.join("/tmp", "lg_audio_cache")
  : path.join(process.cwd(), "services", "audio_cache");

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function synthesizeWithAzure(
  text: string,
  key: string,
  region: string
): Promise<{
  bytes: Buffer;
  contentType: string;
} | null> {
  if (!key || !region) return null;

  const voice = process.env.AZURE_AR_EG_VOICE || "ar-EG-SalmaNeural";
  const ssml = `<speak version='1.0' xml:lang='ar-EG'><voice xml:lang='ar-EG' name='${voice}'>${escapeXml(
    text
  )}</voice></speak>`;

  const res = await fetch(
    `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`,
    {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm",
        "User-Agent": "LanguageGames",
      },
      body: ssml,
      signal: AbortSignal.timeout(15000),
    }
  );

  if (!res.ok) {
    console.error("[pronounce] Azure TTS error:", res.status);
    return null;
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength <= 44) return null;
  return { bytes: buf, contentType: "audio/wav" };
}

function tryReadCache(filePath: string): Buffer | null {
  try {
    if (fs.existsSync(filePath)) {
      const cached = fs.readFileSync(filePath);
      if (cached.byteLength > 44) return cached;
    }
  } catch {
    // Ignore cache read error
  }
  return null;
}

function tryWriteCache(filePath: string, bytes: Buffer): void {
  if (bytes.byteLength <= 44) return;
  try {
    fs.mkdirSync(AUDIO_CACHE_DIR, { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, bytes);
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Ignore cache write errors
  }
}

/**
 * Proxies TTS requests for Arabic:
 * - Honors user's requested mode / saved Profile Settings (`browser` | `local` | `azure`)
 * - Uses provider-scoped WAV cache (`egtts_*` / `azure_*`)
 * - Supports user's own encrypted Azure Speech key (BYO key, no shared quota)
 *   or optional server-wide capped Azure Neural ar-EG TTS
 */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { text, lang, mode } = await req.json();

    if (!text || typeof text !== "string" || !text.trim()) {
      return NextResponse.json({ error: "Text is required" }, { status: 400 });
    }

    if (lang !== "ar") {
      return NextResponse.json(
        {
          error:
            "This endpoint only supports Arabic. Use browser TTS for other languages.",
        },
        { status: 400 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        ttsPreference: true,
        azureSpeechKey: true,
        azureRegion: true,
      },
    });

    const normalizedRequested =
      mode === "cloud"
        ? "azure"
        : mode === "browser" || mode === "local" || mode === "azure"
        ? mode
        : null;

    const effectiveMode =
      normalizedRequested ||
      (dbUser?.ttsPreference as "browser" | "local" | "azure" | null) ||
      (IS_HOSTED ? "azure" : "local");

    if (effectiveMode === "browser") {
      return NextResponse.json(
        { error: "Browser TTS selected; using browser speech synthesis" },
        { status: 503 }
      );
    }

    const trimmedText = text.trim();
    const cacheKey = crypto
      .createHash("sha256")
      .update(trimmedText, "utf8")
      .digest("hex");

    const egttsCachePath = path.join(AUDIO_CACHE_DIR, `egtts_${cacheKey}.wav`);
    const legacyCachePath = path.join(AUDIO_CACHE_DIR, `${cacheKey}.wav`);
    const azureCachePath = path.join(AUDIO_CACHE_DIR, `azure_${cacheKey}.wav`);

    // 1) Local EGTTS (when mode is "local")
    if (effectiveMode === "local") {
      const cachedEgtts =
        tryReadCache(egttsCachePath) || tryReadCache(legacyCachePath);
      if (cachedEgtts) {
        return new NextResponse(new Uint8Array(cachedEgtts), {
          status: 200,
          headers: {
            "Content-Type": "audio/wav",
            "Content-Length": cachedEgtts.byteLength.toString(),
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-TTS-Cache": "HIT",
            "X-TTS-Provider": "egtts-local",
          },
        });
      }

      const shouldTryLocalService =
        !IS_HOSTED || Boolean(process.env.TTS_SERVICE_URL);
      if (shouldTryLocalService) {
        try {
          const response = await fetch(`${TTS_SERVICE_URL}/tts`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: trimmedText, lang }),
            signal: AbortSignal.timeout(30000),
          });

          if (response.ok) {
            const audioBytes = Buffer.from(await response.arrayBuffer());
            tryWriteCache(egttsCachePath, audioBytes);

            return new NextResponse(new Uint8Array(audioBytes), {
              status: 200,
              headers: {
                "Content-Type": "audio/wav",
                "Content-Length": audioBytes.byteLength.toString(),
                "Cache-Control": "public, max-age=31536000, immutable",
                "X-TTS-Cache": "MISS",
                "X-TTS-Provider": "egtts-local",
              },
            });
          }
        } catch {
          // Fall through to Azure if configured, or 503 browser fallback
        }
      }
    }

    // 2) Azure Neural TTS (BYO user key first, then optional server key)
    let userAzureKey: string | null = null;
    const userAzureRegion = dbUser?.azureRegion?.trim() || null;
    if (dbUser?.azureSpeechKey && userAzureRegion) {
      try {
        userAzureKey = decryptSecret(dbUser.azureSpeechKey);
      } catch {
        userAzureKey = null;
      }
    }

    const hasUserAzure = Boolean(userAzureKey && userAzureRegion);
    const hasServerAzure = Boolean(
      process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION
    );

    if (hasUserAzure || hasServerAzure) {
      const cachedAzure = tryReadCache(azureCachePath);
      if (cachedAzure) {
        return new NextResponse(new Uint8Array(cachedAzure), {
          status: 200,
          headers: {
            "Content-Type": "audio/wav",
            "Content-Length": cachedAzure.byteLength.toString(),
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-TTS-Cache": "HIT",
            "X-TTS-Provider": "azure-ar-eg",
          },
        });
      }

      if (hasUserAzure && userAzureKey && userAzureRegion) {
        const azureRes = await synthesizeWithAzure(
          trimmedText,
          userAzureKey,
          userAzureRegion
        );
        if (azureRes) {
          tryWriteCache(azureCachePath, azureRes.bytes);
          return new NextResponse(new Uint8Array(azureRes.bytes), {
            status: 200,
            headers: {
              "Content-Type": azureRes.contentType,
              "Content-Length": azureRes.bytes.byteLength.toString(),
              "Cache-Control": "public, max-age=31536000, immutable",
              "X-TTS-Cache": "MISS",
              "X-TTS-Provider": "azure-ar-eg-user",
            },
          });
        }
      }

      if (hasServerAzure) {
        const quota = await checkAndIncrementQuota({
          userId: user.id,
          kind: "tts_chars",
          amount: trimmedText.length,
          userLimit: Number(process.env.AZURE_TTS_USER_MONTHLY_CHARS || 10000),
          globalLimit: Number(
            process.env.AZURE_TTS_GLOBAL_MONTHLY_CHARS || 450000
          ),
          periodType: "month",
        });

        if (!quota.allowed) {
          return NextResponse.json(
            { error: "Monthly neural TTS quota reached; using browser TTS" },
            { status: 503 }
          );
        }

        const azureRes = await synthesizeWithAzure(
          trimmedText,
          process.env.AZURE_SPEECH_KEY!,
          process.env.AZURE_SPEECH_REGION!
        );
        if (azureRes) {
          tryWriteCache(azureCachePath, azureRes.bytes);
          return new NextResponse(new Uint8Array(azureRes.bytes), {
            status: 200,
            headers: {
              "Content-Type": azureRes.contentType,
              "Content-Length": azureRes.bytes.byteLength.toString(),
              "Cache-Control": "public, max-age=31536000, immutable",
              "X-TTS-Cache": "MISS",
              "X-TTS-Provider": "azure-ar-eg",
            },
          });
        }
      }
    }

    return NextResponse.json(
      { error: "TTS service unavailable; using browser TTS" },
      { status: 503 }
    );
  } catch (error: any) {
    console.error("[pronounce] Error:", error);
    return NextResponse.json(
      { error: "TTS service unavailable", details: error.message },
      { status: 503 }
    );
  }
}

/**
 * Health check endpoint to verify TTS service availability
 */
export async function GET() {
  try {
    if (IS_HOSTED && !process.env.TTS_SERVICE_URL) {
      return NextResponse.json(
        {
          available: Boolean(
            process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION
          ),
          mode: "cloud",
        },
        { status: 200 }
      );
    }

    const response = await fetch(`${TTS_SERVICE_URL}/health`, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });

    if (!response.ok) {
      return NextResponse.json(
        { available: false, error: "Service not responding" },
        { status: 503 }
      );
    }

    const data = await response.json();
    return NextResponse.json({ available: true, ...data });
  } catch (error: any) {
    return NextResponse.json(
      { available: false, error: error.message },
      { status: 503 }
    );
  }
}

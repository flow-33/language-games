import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const TTS_SERVICE_URL = process.env.TTS_SERVICE_URL || "http://localhost:8001";

function fallbackStatus(opts: {
  serverAzure: boolean;
  userAzureConfigured: boolean;
  ttsPreference: string | null;
  isHosted: boolean;
}) {
  const azureConfigured = opts.serverAzure || opts.userAzureConfigured;
  return {
    available: false,
    model_loaded: false,
    device: azureConfigured ? "azure" : "browser",
    fallback: "browser",
    azureConfigured,
    userAzureConfigured: opts.userAzureConfigured,
    ttsPreference: opts.ttsPreference,
    isHosted: opts.isHosted,
    loading: {
      status: "idle" as const,
      stage: null,
      progress: 0,
      message: azureConfigured
        ? "Using Azure Egyptian Arabic voice (with browser fallback)"
        : "Using browser speech synthesis",
      error: null,
      memory_mb: 0,
    },
  };
}

/**
 * Proxies TTS service status requests
 */
export async function GET() {
  const serverAzure = Boolean(
    process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION
  );
  const isHosted = Boolean(
    process.env.VERCEL ||
      process.env.RAILWAY_ENVIRONMENT ||
      process.env.RAILWAY_PROJECT_ID
  );

  let userAzureConfigured = false;
  let ttsPreference: string | null = null;
  const user = await getCurrentUser();
  if (user) {
    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        ttsPreference: true,
        azureSpeechKey: true,
        azureRegion: true,
      },
    });
    if (dbUser) {
      ttsPreference = dbUser.ttsPreference;
      userAzureConfigured = Boolean(
        dbUser.azureSpeechKey && dbUser.azureRegion
      );
    }
  }

  const azureConfigured = serverAzure || userAzureConfigured;

  if (isHosted && !process.env.TTS_SERVICE_URL) {
    return NextResponse.json(
      fallbackStatus({
        serverAzure,
        userAzureConfigured,
        ttsPreference,
        isHosted,
      })
    );
  }

  try {
    const response = await fetch(`${TTS_SERVICE_URL}/status`, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });

    if (!response.ok) {
      return NextResponse.json(
        fallbackStatus({
          serverAzure,
          userAzureConfigured,
          ttsPreference,
          isHosted,
        })
      );
    }

    const data = await response.json();
    return NextResponse.json({
      ...data,
      available: true,
      azureConfigured,
      userAzureConfigured,
      ttsPreference,
      isHosted,
    });
  } catch {
    return NextResponse.json(
      fallbackStatus({
        serverAzure,
        userAzureConfigured,
        ttsPreference,
        isHosted,
      })
    );
  }
}

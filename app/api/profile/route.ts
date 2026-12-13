import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  getCurrentUser,
  encryptSecret,
  toSafeUserProfile,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

const PROFILE_SELECT = {
  id: true,
  email: true,
  name: true,
  ttsPreference: true,
  azureSpeechKey: true,
  azureRegion: true,
} as const;

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: PROFILE_SELECT,
  });

  if (!dbUser) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({ user: toSafeUserProfile(dbUser) });
}

const patchSchema = z.object({
  name: z.string().max(100).nullable().optional(),
  ttsPreference: z.enum(["browser", "local", "azure"]).nullable().optional(),
  azureSpeechKey: z.string().max(300).nullable().optional(),
  azureRegion: z.string().max(64).nullable().optional(),
});

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const json = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid profile data", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { name, ttsPreference, azureSpeechKey, azureRegion } = parsed.data;
  const data: Record<string, string | null> = {};

  if (name !== undefined) {
    const trimmed = name === null ? "" : name.trim();
    data.name = trimmed ? trimmed : null;
  }

  if (ttsPreference !== undefined) {
    data.ttsPreference = ttsPreference;
  }

  if (azureRegion !== undefined) {
    const trimmed = azureRegion === null ? "" : azureRegion.trim().toLowerCase();
    data.azureRegion = trimmed ? trimmed : null;
  }

  if (azureSpeechKey !== undefined) {
    const trimmed = azureSpeechKey === null ? "" : azureSpeechKey.trim();
    data.azureSpeechKey = trimmed ? encryptSecret(trimmed) : null;
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data,
    select: PROFILE_SELECT,
  });

  return NextResponse.json({ user: toSafeUserProfile(updated) });
}

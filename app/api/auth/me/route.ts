import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser, toSafeUserProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ user: null });
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      email: true,
      name: true,
      ttsPreference: true,
      azureSpeechKey: true,
      azureRegion: true,
    },
  });

  return NextResponse.json({
    user: dbUser ? toSafeUserProfile(dbUser) : null,
  });
}

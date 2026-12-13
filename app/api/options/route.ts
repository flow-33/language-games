import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// GET /api/options?deckId=...&lang=...&excludeId=...&n=3&field=back|front
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const deckId = url.searchParams.get("deckId");
  const lang = url.searchParams.get("lang");
  const excludeId = url.searchParams.get("excludeId");
  const n = Math.max(1, Math.min(6, parseInt(url.searchParams.get("n") || "3", 10)));
  const field = (url.searchParams.get("field") || "back").toLowerCase();
  
  if (!deckId && !lang) return NextResponse.json({ error: "deckId or lang required" }, { status: 400 });

  const where: any = { userId: user.id, suspended: false, id: { not: excludeId || undefined } };
  if (deckId) where.deckId = deckId;
  else if (lang) where.lang = lang;

  let candidates = await prisma.card.findMany({
    where,
    select: { back: true, front: true },
    take: 50,
  });

  // Fallback to same language if deckId produced fewer candidates than requested
  if (candidates.length < n && lang) {
    const fallbackCandidates = await prisma.card.findMany({
      where: { userId: user.id, suspended: false, lang, id: { not: excludeId || undefined } },
      select: { back: true, front: true },
      take: 50,
    });
    candidates = [...candidates, ...fallbackCandidates];
  }

  const uniq = Array.from(new Set(candidates.map((c) => (field === "front" ? c.front : c.back)))).filter(Boolean);
  // simple random sample
  for (let i = uniq.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [uniq[i], uniq[j]] = [uniq[j], uniq[i]];
  }
  return NextResponse.json(uniq.slice(0, n));
}



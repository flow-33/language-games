import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { folderPaths } from "@/lib/sharing";
import { isLangCode } from "@/lib/langs";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function vocabCell(v: string | null | undefined): string {
  return (v ?? "").replace(/\|/g, "/").replace(/[\r\n]+/g, " ").trim();
}

// GET /api/export?lang=ar&deckId=a,b&format=csv|vocab
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const lang = url.searchParams.get("lang");
  const format = url.searchParams.get("format") === "vocab" ? "vocab" : "csv";
  const deckIds = (url.searchParams.get("deckId") || "").split(",").filter(Boolean);
  if (lang && !isLangCode(lang)) return NextResponse.json({ error: "Unknown language" }, { status: 400 });

  const cards = await prisma.card.findMany({
    where: {
      userId: user.id,
      ...(lang ? { lang } : {}),
      ...(deckIds.length ? { deckId: { in: deckIds } } : {}),
    },
    orderBy: [{ deckId: "asc" }, { createdAt: "asc" }],
    include: { deck: { select: { name: true, folderId: true } } },
  });
  const folders = await prisma.folder.findMany({
    where: { userId: user.id },
    select: { id: true, name: true, parentId: true },
  });
  const paths = folderPaths(folders);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `language-games-${lang || "all"}-${stamp}`;

  if (format === "vocab") {
    // One LG-VOCAB block per deck, so it can be imported again deck by deck.
    const byDeck = new Map<string, typeof cards>();
    for (const c of cards) {
      const key = c.deck?.name ?? "No deck";
      byDeck.set(key, [...(byDeck.get(key) ?? []), c]);
    }
    const blocks = Array.from(byDeck.entries()).map(([deck, list]) =>
      [
        `#LG-VOCAB v1 lang=${list[0].lang}`,
        `#deck: ${deck}`,
        ...list.map((c) =>
          [c.front, c.back, c.pos, c.pronunciation, c.notes, c.example, c.exampleTranslation].map(vocabCell).join(" | ")
        ),
      ].join("\n")
    );
    return new NextResponse(blocks.join("\n\n") + "\n", {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${base}.txt"`,
      },
    });
  }

  const header = [
    "front", "back", "type", "pronunciation", "notes", "example", "example_translation",
    "language", "deck", "folder", "mastery_percent", "reviews", "next_review",
  ];
  const rows = cards.map((c) =>
    [
      c.front, c.back, c.pos, c.pronunciation, c.notes, c.example, c.exampleTranslation,
      c.lang, c.deck?.name, c.deck?.folderId ? paths.get(c.deck.folderId) : "",
      Math.round((c.mastery ?? 0) * 100), c.repCount, c.due.toISOString().slice(0, 10),
    ].map(csvCell).join(",")
  );
  // The BOM makes Excel read Arabic, Hindi and Chinese correctly.
  return new NextResponse("﻿" + [header.join(","), ...rows].join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${base}.csv"`,
    },
  });
}

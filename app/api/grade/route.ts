import dayjs from "dayjs";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { z } from "zod";

// Implementation of the SM-2 spaced repetition algorithm.
function sm2(
  params: { ease: number; interval: number; repCount: number },
  q: number
) {
  const { ease, interval, repCount } = params;
  // Adjust ease factor based on quality of response.
  // Grade 4 (MCQ exact) gets a small boost instead of neutral (0.05 instead of 0)
  let easeChange = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
  // Boost grade 4 from 0 to 0.05 (small positive boost)
  if (q === 4) easeChange = 0.05;
  let newEase = Math.max(1.3, ease + easeChange);
  let newRep = q < 3 ? 0 : repCount + 1;
  let newInterval = 1;
  if (q < 3) newInterval = 1;
  else if (newRep === 1) newInterval = 1;
  else if (newRep === 2) newInterval = 6;
  else newInterval = Math.round(interval * newEase);
  return {
    ease: newEase,
    interval: newInterval,
    repCount: newRep,
    due: dayjs().add(newInterval, "day").toDate(),
  };
}

// Calculate new mastery based on gravity effects and bidirectional requirements
function calculateNewMastery(
  currentMastery: number,
  reviewType: string,
  direction: string,
  perfectFrontToBack: number,
  perfectBackToFront: number
): number {
  let rawMastery: number;
  
  // Apply gravity effects based on review type
  if (reviewType === "written-wrong" || reviewType === "mcq-wrong" || reviewType === "skip") {
    // Wrong answer: decrease mastery
    rawMastery = Math.max(0, currentMastery - 0.15);
  } else if (reviewType === "mcq-exact" || reviewType === "mcq-almost") {
    // MCQ: gravity towards 60%
    rawMastery = 0.7 * currentMastery + 0.3 * 0.6;
  } else if (reviewType === "written-almost") {
    // Written almost: gravity towards 80%
    rawMastery = 0.7 * currentMastery + 0.3 * 0.8;
  } else if (reviewType === "written-exact") {
    // Written perfect: gravity towards 100%
    rawMastery = 0.7 * currentMastery + 0.3 * 1.0;
  } else {
    // Fallback: no change
    rawMastery = currentMastery;
  }
  
  // Apply bidirectional cap logic
  const isBidirectional = perfectFrontToBack >= 2 && perfectBackToFront >= 2;
  const isOneDirectional = (perfectFrontToBack >= 1 && perfectBackToFront === 0) || 
                           (perfectFrontToBack === 0 && perfectBackToFront >= 1);
  
  let finalMastery = rawMastery;
  
  if (isOneDirectional) {
    // Cap at 90% if only one direction is mastered
    finalMastery = Math.min(rawMastery, 0.9);
  }
  // If bidirectional, allow full range 0-100% (no cap needed)
  
  // Ensure mastery stays within bounds
  finalMastery = Math.max(0, Math.min(1, finalMastery));
  
  return finalMastery;
}

// Handle POST requests to update flashcard spacing based on user grade.
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const schema = z.object({ 
      id: z.string().min(1), 
      q: z.number().int().min(0).max(5),
      type: z.enum(["written-exact", "written-almost", "written-wrong", "mcq-exact", "mcq-almost", "mcq-wrong", "skip"]).optional(),
      direction: z.enum(["frontToBack", "backToFront"]).optional()
    });
    const json = await req.json();
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const { id, q, type, direction } = parsed.data;
    const c = await prisma.card.findFirst({ where: { id, userId: user.id } });
    if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
    
    // Store old state before update (using type assertion for new fields)
    const oldEase = c.ease;
    const oldInterval = c.interval;
    const oldRepCount = c.repCount;
    const cardWithMastery = c as typeof c & { mastery?: number; perfectFrontToBack?: number; perfectBackToFront?: number };
    const masteryBefore = cardWithMastery.mastery ?? 0;
    const perfectFrontToBack = cardWithMastery.perfectFrontToBack ?? 0;
    const perfectBackToFront = cardWithMastery.perfectBackToFront ?? 0;
    
    // Calculate SM-2 updates
    const upd = sm2(
      { ease: c.ease, interval: c.interval, repCount: c.repCount },
      q
    );
    
    // Calculate new mastery
    const reviewType = type || (q >= 3 ? "written-exact" : "written-wrong");
    const reviewDirection = direction || "frontToBack"; // Default fallback
    const masteryAfter = calculateNewMastery(
      masteryBefore,
      reviewType,
      reviewDirection,
      perfectFrontToBack,
      perfectBackToFront
    );
    
    // Update perfect counts if this was a written-exact answer
    let newPerfectFrontToBack = perfectFrontToBack;
    let newPerfectBackToFront = perfectBackToFront;
    if (reviewType === "written-exact") {
      if (reviewDirection === "frontToBack") {
        newPerfectFrontToBack = perfectFrontToBack + 1;
      } else {
        newPerfectBackToFront = perfectBackToFront + 1;
      }
    }
    
    // Update card with all new values (using type assertion for new fields)
    await prisma.card.update({ 
      where: { id }, 
      data: {
        ...upd,
        mastery: masteryAfter,
        perfectFrontToBack: newPerfectFrontToBack,
        perfectBackToFront: newPerfectBackToFront,
      } as any
    });
    
    // Get the next attempt number (count existing reviews + 1)
    const reviewCount = await (prisma as any).reviewHistory.count({ where: { cardId: id } });
    const attemptNumber = reviewCount + 1;
    
    // Store review history
    await (prisma as any).reviewHistory.create({
      data: {
        cardId: id,
        attemptNumber,
        grade: q,
        type: reviewType,
        direction: reviewDirection,
        oldEase,
        oldInterval,
        oldRepCount,
        masteryBefore,
        newEase: upd.ease,
        newInterval: upd.interval,
        newRepCount: upd.repCount,
        masteryAfter,
      }
    });
    
    // Detailed console logging
    const isBidirectional = newPerfectFrontToBack >= 2 && newPerfectBackToFront >= 2;
    const isOneDirectional = (newPerfectFrontToBack >= 1 && newPerfectBackToFront === 0) || 
                             (newPerfectFrontToBack === 0 && newPerfectBackToFront >= 1);
    
    console.log("[mastery:update]", {
      cardId: id,
      attemptNumber,
      reviewType,
      direction: reviewDirection,
      masteryBefore: Math.round(masteryBefore * 100) + "%",
      masteryAfter: Math.round(masteryAfter * 100) + "%",
      change: Math.round((masteryAfter - masteryBefore) * 100) + "%",
      perfectCounts: {
        frontToBack: newPerfectFrontToBack,
        backToFront: newPerfectBackToFront,
      },
      directionality: isBidirectional ? "bidirectional" : isOneDirectional ? "1-directional (capped at 90%)" : "neither",
      gravityTarget: reviewType === "mcq-exact" || reviewType === "mcq-almost" ? "60%" :
                    reviewType === "written-almost" ? "80%" :
                    reviewType === "written-exact" ? "100%" : null,
    });
    
    return NextResponse.json({ 
      ok: true,
      mastery: masteryAfter,
      perfectFrontToBack: newPerfectFrontToBack,
      perfectBackToFront: newPerfectBackToFront,
    });
  } catch (err) {
    console.error("[grade] Error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
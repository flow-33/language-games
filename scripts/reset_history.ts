import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function resetHistory() {
  console.log("🔄 Resetting all review history and card states...");
  
  try {
    // Delete all review history
    const deletedReviews = await prisma.reviewHistory.deleteMany({});
    console.log(`✅ Deleted ${deletedReviews.count} review history records`);
    
    // Reset all cards to initial state
    const resetCards = await prisma.card.updateMany({
      data: {
        ease: 2.5,
        interval: 0,
        repCount: 0,
        due: new Date(), // Set due date to now so cards are immediately available
        mastery: 0.0,
        perfectFrontToBack: 0,
        perfectBackToFront: 0,
      }
    });
    console.log(`✅ Reset ${resetCards.count} cards to initial state`);
    
    console.log("\n✨ Reset complete! All cards now have 0 attempts and are ready for practice.");
    console.log("📊 The database is now the single source of truth for review history.");
  } catch (error) {
    console.error("❌ Error resetting history:", error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

resetHistory();


import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const nouraWords = [
  { front: "امتنان", back: "Gratitude" },
  { front: "سعادة", back: "Happiness" },
  { front: "انطباع", back: "impression" },
  { front: "شائع", back: "common" },
  { front: "اخطاء", back: "mistakes" },
  { front: "خطأ", back: "mistake" },
  { front: "الجو", back: "the weather" },
  { front: "مزهل", back: "cool" },
];

async function restoreNourasWords() {
  console.log("🔄 Restoring Noura's Words deck...");
  
  try {
    // Find or create the deck
    let deck = await prisma.deck.findFirst({
      where: {
        name: "Noura's Words",
        lang: "ar",
      },
    });
    
    if (!deck) {
      deck = await prisma.deck.create({
        data: {
          name: "Noura's Words",
          lang: "ar",
        },
      });
      console.log(`✅ Created deck: ${deck.name}`);
    } else {
      console.log(`✅ Found existing deck: ${deck.name}`);
    }
    
    // Create all cards
    let created = 0;
    let skipped = 0;
    
    for (const word of nouraWords) {
      try {
        await prisma.card.create({
          data: {
            lang: "ar",
            front: word.front,
            back: word.back,
            deckId: deck.id,
            ease: 2.5,
            interval: 0,
            repCount: 0,
            mastery: 0.0,
            perfectFrontToBack: 0,
            perfectBackToFront: 0,
            due: new Date(),
          },
        });
        created++;
        console.log(`  ✅ Created: ${word.front} → ${word.back}`);
      } catch (error: any) {
        // Card might already exist (unique constraint)
        if (error.code === "P2002") {
          skipped++;
          console.log(`  ⏭️  Skipped (already exists): ${word.front} → ${word.back}`);
        } else {
          throw error;
        }
      }
    }
    
    console.log(`\n✨ Restore complete!`);
    console.log(`   Created: ${created} cards`);
    console.log(`   Skipped: ${skipped} cards (already exist)`);
  } catch (error) {
    console.error("❌ Error restoring Noura's Words:", error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

restoreNourasWords();


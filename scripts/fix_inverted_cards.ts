import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function fixInvertedCards() {
  console.log("🔄 Fixing inverted cards in Arabic decks...");
  
  try {
    // Find the decks
    const deckNames = ["Family", "Life", "Adjectives"];
    const decks = await prisma.deck.findMany({
      where: {
        lang: "ar",
        name: { in: deckNames },
      },
    });

    if (decks.length === 0) {
      console.log("❌ No matching decks found.");
      return;
    }

    console.log(`✅ Found ${decks.length} deck(s): ${decks.map(d => d.name).join(", ")}`);

    let totalFixed = 0;

    for (const deck of decks) {
      console.log(`\n📦 Processing deck: ${deck.name}`);
      
      // Get all cards in this deck
      const cards = await prisma.card.findMany({
        where: { deckId: deck.id },
      });

      console.log(`   Found ${cards.length} cards`);

      // Swap front and back for each card
      // To respect the unique constraint on (lang, front, deckId),
      // we skip any card where the desired new front already exists
      // as another card's front in the same deck and language.
      for (const card of cards) {
        const newFront = card.back;

        // Check for potential unique constraint violation
        const conflict = await prisma.card.findFirst({
          where: {
            id: { not: card.id },
            deckId: card.deckId,
            lang: card.lang,
            front: newFront,
          },
          select: { id: true },
        });

        if (conflict) {
          console.log(
            `   ⚠️  Skipping card ${card.id} in "${deck.name}" because new front would duplicate an existing card`
          );
          continue;
        }

        await prisma.card.update({
          where: { id: card.id },
          data: {
            front: newFront,
            back: card.front,
          },
        });

        totalFixed++;
      }

      console.log(`   ✅ Finished processing "${deck.name}"`);
    }

    console.log(`\n✨ Fix complete!`);
    console.log(`   Total cards fixed: ${totalFixed}`);
  } catch (error) {
    console.error("❌ Error fixing inverted cards:", error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

fixInvertedCards();


import { PrismaClient } from "@prisma/client";
import * as fs from "fs";
import * as path from "path";
import { execSync } from "child_process";

const prisma = new PrismaClient();

/**
 * Safe schema update script that:
 * 1. Creates a backup before any schema changes
 * 2. Uses migrations instead of force-reset
 * 3. Provides rollback instructions
 */
async function safeSchemaUpdate() {
  const dbPath = path.join(process.cwd(), "prisma", "dev.db");
  const backupDir = path.join(process.cwd(), "prisma", "backups");

  try {
    console.log("🛡️  Safe Schema Update");
    console.log("====================\n");

    // Step 1: Create backup
    console.log("1️⃣  Creating backup...");
    if (fs.existsSync(dbPath)) {
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, -5);
      const backupPath = path.join(backupDir, `dev.db.backup.${timestamp}`);
      fs.copyFileSync(dbPath, backupPath);
      console.log(`   ✅ Backup created: ${backupPath}\n`);
    } else {
      console.log("   ⚠️  No existing database to backup\n");
    }

    // Step 2: Generate Prisma client
    console.log("2️⃣  Generating Prisma client...");
    execSync("npx prisma generate", { stdio: "inherit" });
    console.log("   ✅ Prisma client generated\n");

    // Step 3: Apply schema changes using migrations
    console.log("3️⃣  Applying schema changes...");
    console.log("   ℹ️  Using 'prisma migrate dev' (safe, non-destructive)");
    console.log("   ⚠️  If you need to reset, use 'prisma migrate reset' (will prompt for confirmation)\n");
    
    try {
      execSync("npx prisma migrate dev --name schema_update", { stdio: "inherit" });
      console.log("\n   ✅ Schema updated successfully!\n");
    } catch (error: any) {
      if (error.message.includes("No schema changes")) {
        console.log("\n   ℹ️  No schema changes detected. Database is up to date.\n");
      } else {
        throw error;
      }
    }

    console.log("✨ Safe update complete!");
    console.log("\n📝 Next steps:");
    console.log("   1. Restart your Next.js dev server");
    console.log("   2. Test your application");
    console.log("   3. If something went wrong, restore with: npm run restore:db");
  } catch (error) {
    console.error("\n❌ Error during safe schema update:", error);
    console.log("\n🔄 To restore from backup:");
    console.log("   npm run restore:db");
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

safeSchemaUpdate();


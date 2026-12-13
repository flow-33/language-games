import { PrismaClient } from "@prisma/client";
import * as fs from "fs";
import * as path from "path";

const prisma = new PrismaClient();

async function backupDatabase() {
  const dbPath = path.join(process.cwd(), "prisma", "dev.db");
  const backupDir = path.join(process.cwd(), "prisma", "backups");
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, -5);
  const backupPath = path.join(backupDir, `dev.db.backup.${timestamp}`);

  try {
    // Create backups directory if it doesn't exist
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
      console.log(`✅ Created backups directory: ${backupDir}`);
    }

    // Check if database exists
    if (!fs.existsSync(dbPath)) {
      console.log("⚠️  Database file not found. Nothing to backup.");
      return;
    }

    // Copy database file
    fs.copyFileSync(dbPath, backupPath);
    const stats = fs.statSync(backupPath);
    const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);

    console.log(`✅ Backup created: ${backupPath}`);
    console.log(`   Size: ${sizeMB} MB`);
    console.log(`   Timestamp: ${timestamp}`);

    // List all backups
    const backups = fs
      .readdirSync(backupDir)
      .filter((f) => f.startsWith("dev.db.backup."))
      .sort()
      .reverse();

    console.log(`\n📦 Total backups: ${backups.length}`);
    if (backups.length > 10) {
      console.log(`⚠️  You have ${backups.length} backups. Consider cleaning up old ones.`);
    }

    // Keep only last 10 backups
    if (backups.length > 10) {
      const toDelete = backups.slice(10);
      for (const file of toDelete) {
        fs.unlinkSync(path.join(backupDir, file));
        console.log(`🗑️  Deleted old backup: ${file}`);
      }
    }
  } catch (error) {
    console.error("❌ Error creating backup:", error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

backupDatabase();


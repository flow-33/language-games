import * as fs from "fs";
import * as path from "path";

const dbPath = path.join(process.cwd(), "prisma", "dev.db");
const backupDir = path.join(process.cwd(), "prisma", "backups");

async function restoreDatabase() {
  try {
    // List all backups
    if (!fs.existsSync(backupDir)) {
      console.log("❌ No backups directory found. Nothing to restore.");
      return;
    }

    const backups = fs
      .readdirSync(backupDir)
      .filter((f) => f.startsWith("dev.db.backup."))
      .sort()
      .reverse();

    if (backups.length === 0) {
      console.log("❌ No backups found.");
      return;
    }

    console.log("📦 Available backups:");
    backups.forEach((backup, index) => {
      const backupPath = path.join(backupDir, backup);
      const stats = fs.statSync(backupPath);
      const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
      const date = backup.replace("dev.db.backup.", "").replace(/-/g, ":");
      console.log(`   ${index + 1}. ${backup} (${sizeMB} MB, ${date})`);
    });

    // Get the most recent backup
    const latestBackup = backups[0];
    const latestBackupPath = path.join(backupDir, latestBackup);

    console.log(`\n🔄 Restoring from: ${latestBackup}`);

    // Backup current database before restoring
    if (fs.existsSync(dbPath)) {
      const currentBackupPath = path.join(
        backupDir,
        `dev.db.pre-restore.${new Date().toISOString().replace(/[:.]/g, "-").slice(0, -5)}`
      );
      fs.copyFileSync(dbPath, currentBackupPath);
      console.log(`✅ Backed up current database before restore`);
    }

    // Restore from backup
    fs.copyFileSync(latestBackupPath, dbPath);
    console.log(`✅ Database restored successfully!`);
    console.log(`\n⚠️  Note: You may need to restart your Next.js dev server for changes to take effect.`);
  } catch (error) {
    console.error("❌ Error restoring database:", error);
    throw error;
  }
}

restoreDatabase();


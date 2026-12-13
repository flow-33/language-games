# Database Safety Guide

## ⚠️ Important: Preventing Data Loss

This project uses SQLite (`prisma/dev.db`), which is a file-based database. **Data can be permanently lost** if you use destructive commands.

## 🛡️ Safe Practices

### ✅ DO: Use Safe Commands

1. **For schema changes**: Use migrations (non-destructive)
   ```bash
   npm run prisma:migrate
   # or
   npx prisma migrate dev
   ```

2. **For safe schema updates**: Use the safe update script
   ```bash
   tsx scripts/safe_schema_update.ts
   ```

3. **Always backup before major changes**:
   ```bash
   npm run backup:db
   ```

### ❌ NEVER: Use Destructive Commands

**NEVER use these commands without a backup:**
- `prisma db push --force-reset` - **WIPES ALL DATA**
- `prisma migrate reset` - **WIPES ALL DATA** (but asks for confirmation)
- Manually deleting `prisma/dev.db` - **WIPES ALL DATA**

## 📦 Backup & Restore

### Create a Backup
```bash
npm run backup:db
```
This creates a timestamped backup in `prisma/backups/`. The script automatically keeps only the last 10 backups.

### Restore from Backup
```bash
npm run restore:db
```
This restores from the most recent backup. The current database is automatically backed up before restoration.

## 🔄 Schema Changes Workflow

### Recommended Workflow:

1. **Backup first**:
   ```bash
   npm run backup:db
   ```

2. **Update schema.prisma** with your changes

3. **Apply changes safely**:
   ```bash
   npm run prisma:migrate
   # or use the safe script:
   tsx scripts/safe_schema_update.ts
   ```

4. **Restart your dev server**:
   ```bash
   npm run dev
   ```

## 🚨 If Data is Lost

1. **Check backups**:
   ```bash
   ls -la prisma/backups/
   ```

2. **Restore from backup**:
   ```bash
   npm run restore:db
   ```

3. **If no backup exists**, check if you have:
   - Git history (if database was committed - not recommended)
   - External backups
   - Export scripts that can recreate data

## 🔮 Future: Production Database

For production, consider migrating to PostgreSQL or another production-grade database:

1. **Better data safety** - Transactions, backups, replication
2. **Better performance** - For larger datasets
3. **Better tooling** - More robust migration tools

To migrate:
1. Update `prisma/schema.prisma` datasource to PostgreSQL
2. Set up a PostgreSQL database (local or cloud)
3. Run migrations
4. Export data from SQLite and import to PostgreSQL

## 📝 Quick Reference

| Command | Purpose | Destructive? |
|---------|---------|--------------|
| `npm run backup:db` | Create backup | ❌ No |
| `npm run restore:db` | Restore from backup | ⚠️ Yes (replaces current) |
| `npm run prisma:migrate` | Apply schema changes | ❌ No (safe) |
| `tsx scripts/safe_schema_update.ts` | Safe schema update with backup | ❌ No |
| `prisma db push` | Quick schema sync (dev only) | ⚠️ Can be destructive |
| `prisma db push --force-reset` | **NEVER USE** | ✅ **YES - WIPES DATA** |
| `prisma migrate reset` | Reset database | ✅ **YES - WIPES DATA** |

## 💡 Tips

- **Always backup before schema changes**
- **Use migrations for production-ready changes**
- **Test schema changes on a copy first**
- **Keep multiple backups** (script auto-keeps last 10)
- **Document any manual database operations**


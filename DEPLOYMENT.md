# Hosting & Multi-User Deployment Guide

Language Games supports both **local desktop mode** (SQLite + optional local GPU EGTTS) and **hosted multi-user mode** (SQLite on a persistent Railway volume or PostgreSQL + per-user accounts + BYO Azure TTS + owner-gated AI).

## 1. Environment Variables

Copy `.env.example` to `.env` (or configure in your hosting dashboard):

- `DATABASE_URL` — `file:./dev.db` locally, `file:/data/prod.db` with a Railway `/data` volume, or a PostgreSQL connection string.
- `DATA_DIR` — Persistent data directory on Railway (e.g., `/data`) for the SQLite file and WAV audio cache.
- `PORT` — Server port (`8080` for Railway private networking behind a reverse proxy).
- `NEXT_PUBLIC_BASE_PATH` — Optional URL prefix such as `/language-games` when hosted under a subpath.
- `COOKIE_SECURE` — Set to `true` when served behind HTTPS so the `lg_session` cookie uses the `Secure` attribute.
- `SETTINGS_ENCRYPTION_KEY` — Random 32-byte hex secret used to AES-256-GCM encrypt per-user Azure Speech keys stored in the database.
- `GEMINI_API_KEY` — Used for AI test generation, dialogue grading, and appeals.
- `WORDSAPI_KEY` — Optional English synonym lookup for appeals.
- `AI_DAILY_LIMIT` — Daily AI requests per allowed user (default: `40`).
- `AI_ALLOWED_EMAILS` — Optional comma-separated list of account emails permitted to use server-side AI features (`GEMINI_API_KEY` / `WORDSAPI_KEY`). Leave empty locally to enable for all local users; set to `<your-owner-email>` on public deployments.
- `AZURE_SPEECH_KEY` & `AZURE_SPEECH_REGION` — Optional server-wide Azure Neural TTS (`ar-EG-SalmaNeural`). Even if unset on the server, any signed-in user can configure their own Azure Speech key & region in **Profile Settings**.
- `AZURE_TTS_USER_MONTHLY_CHARS` — Monthly char cap per user for server-provided Azure TTS (default: `10000`).
- `APP_URL` — Optional public origin (e.g. `https://apps.flowfournier.com`) used to build links in emails and invitations. Defaults to the request's host.
- `RESEND_API_KEY` & `EMAIL_FROM` — Optional email through [Resend](https://resend.com). When both are set: **Forgot password?** emails a 1-hour reset link, new accounts get a confirmation email (7-day link) and a reminder banner until confirmed, and **Classes & sharing** offers "Send from Language Games". Without them, invitations are shared by copy link or the person's own mail app, and password reset is not available. (`INVITE_FROM_EMAIL` is accepted as an older name for `EMAIL_FROM`.)
- `AZURE_TTS_GLOBAL_MONTHLY_CHARS` — Global monthly char cap across users for server-provided Azure TTS (default: `450000`, below Azure's 500k F0 free tier).

## 2. Option A: Railway Deployment (SQLite + Persistent `/data` Volume)

Recommended for zero external database maintenance fees:

1. Add the service in Railway connected to this repository, attach a Volume mounted at `/data`, and set the environment variables (`PORT=8080`, `NEXT_PUBLIC_BASE_PATH=/language-games`, `DATA_DIR=/data`, `DATABASE_URL=file:/data/prod.db`, `COOKIE_SECURE=true`, `SETTINGS_ENCRYPTION_KEY`, `AI_ALLOWED_EMAILS=<your-owner-email>`, `GEMINI_API_KEY`, etc.).
2. `railway.json` runs `npx prisma generate && npm run build` at build time and `node scripts/start_railway.mjs` at startup (which runs `npx prisma db push --skip-generate` and launches Next.js listening on `::` port `$PORT`).
3. If migrating an existing owner account (`OWNER_EMAIL=<your-owner-email>`) from local SQLite:
   ```bash
   OWNER_EMAIL=<your-owner-email> npx tsx scripts/migrate_sqlite_to_postgres.ts --export
   ```
   Then run `--import` in the target environment (`prisma/backups/owner_export.json` is gitignored).
4. Visit `/login` (or `/language-games/login`), open **Create / Claim**, enter `<your-owner-email>`, and set your password of choice.

## 3. Option B: Vercel + Hosted PostgreSQL (Supabase or Neon)

1. Create a free Postgres database on Supabase or Neon and set `DATABASE_URL` to your Postgres connection string.
2. Push the Postgres schema and generate the client:
   ```bash
   npx prisma db push --schema=prisma/schema.postgres.prisma
   npx prisma generate --schema=prisma/schema.postgres.prisma
   ```
3. Set Vercel **Build Command** to:
   ```bash
   npx prisma generate --schema=prisma/schema.postgres.prisma && npm run build
   ```
4. Export/import your personal account with `OWNER_EMAIL=<your-owner-email>`:
   ```bash
   # With local SQLite DATABASE_URL:
   OWNER_EMAIL=<your-owner-email> npx tsx scripts/migrate_sqlite_to_postgres.ts --export
   # Switch DATABASE_URL to Postgres, regenerate Postgres client, and import:
   npx prisma generate --schema=prisma/schema.postgres.prisma
   npx tsx scripts/migrate_sqlite_to_postgres.ts --import
   ```
5. Visit `/login`, open **Create / Claim**, enter `<your-owner-email>`, and set your password of choice.

## 4. Optional Local Egyptian Arabic Voice (EGTTS-V0.1)

Hosted users default to **Browser TTS** (or their own Azure Speech key configured in **Profile Settings**). Anyone who wants to run [OmarSamir/EGTTS-V0.1](https://huggingface.co/OmarSamir/EGTTS-V0.1) locally on their own GPU can start `services/tts_service.py` with their hosted origin allowed:

```bash
TTS_ALLOWED_ORIGINS="https://apps.flowfournier.com" python services/tts_service.py
```

Then select **Local EGTTS** in **Profile Settings** or toggle **"Use Local EGTTS running on my PC (127.0.0.1:8001)"** in the Arabic TTS pill menu.

## 5. Backlog / Future Roadmap

- **Monetization & Paid Tiers**: Add a registration + payment-link flow (e.g., Stripe checkout/webhooks) with clear free vs. paid quotas for server-hosted AI tests and neural TTS.
- **Database Scaling**: Migrate from the single-volume SQLite setup (`/data/prod.db`) to managed PostgreSQL when concurrent write traffic or commercial tier users grow.

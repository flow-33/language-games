# Language Games

Multi-user language-learning flashcard, Learn mode, and spaced-repetition (SM-2) web application supporting Egyptian Arabic, Spanish, French, Hindi, and Mandarin, with optional Egyptian Arabic TTS and AI-assisted practice tests.

## Features

- **Dashboard**: View due cards, total vocabulary progress, and language breakdowns.
- **Learn Mode**: Interactive warm-up sessions using micro-batches, a pair-matching board, and flashcard triage.
- **Practice Mode**: SM-2 spaced repetition review with AI-generated practice tests and answer appeals.
- **Deck & Card Management**: Organize decks, edit vocabulary inline, bulk-edit cards, and filter by deck or language.
- **Classes & Sharing**: Group decks into folders and subfolders, invite a teacher or student by email, and choose per folder whether they can view, add & edit cards, or see your progress. Teachers see only the folders shared with them, in the connection's language.
- **Import from text with AI**: Copy a per-language prompt into any AI, paste its answer (the `LG-VOCAB v1` format: term | translation | type | pronunciation | notes | example | example translation), review, and import with part-of-speech tags.
- **Bulk Import**: Paste directly from spreadsheets / CSV / TSV text or upload `.csv` / `.tsv` files with automatic vocabulary section filtering.
- **Multi-User Accounts & Data Isolation**: Each user has private decks, cards, review progress, and per-user preferences.
- **Profile Settings & Optional Egyptian Arabic TTS**: Configure your display name, default TTS source (Browser `ar-EG` TTS, Bring-Your-Own Azure Neural TTS `ar-EG-SalmaNeural`, or optional local [OmarSamir/EGTTS-V0.1](https://huggingface.co/OmarSamir/EGTTS-V0.1) GPU speech synthesis), and encrypted Azure Speech credentials from Profile Settings.

## Project Structure

- `app/` – Next.js App Router pages and API routes.
- `components/` – UI components for dashboard, Learn mode, card tables, profile settings, and TTS controls.
- `lib/` – Shared database, authentication, encryption, subpath routing, CSV/TSV parsing, and speech helpers.
- `prisma/` – SQLite (`schema.prisma`) and PostgreSQL (`schema.postgres.prisma`) schemas.
- `scripts/` – Database backup/migration, Railway runtime launcher, and vocabulary import utilities.
- `services/` – Optional local Python EGTTS service (`tts_service.py`).
- `launcher/` – Windows desktop launcher build scripts.

## Running Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and adjust as needed.

3. **Generate Prisma client and push schema:**
   ```bash
   npx prisma generate
   npm run prisma:push
   ```

4. **Start the development server:**
   ```bash
   npm run dev
   # Open http://localhost:3000
   ```

5. **Optional CLI TSV import:**
   ```bash
   npm run import:tsv -- data/vocab.tsv
   ```

## Hosting

See [DEPLOYMENT.md](./DEPLOYMENT.md) for hosted multi-user deployment instructions (Railway SQLite volume or PostgreSQL + Vercel).

## License

This software is free for personal and non-commercial use under the [PolyForm Noncommercial License 1.0.0](./LICENSE).

For commercial licensing inquiries or royalty agreements, please open an issue on this GitHub repository or reach out via [flowfournier.com](https://www.flowfournier.com/).

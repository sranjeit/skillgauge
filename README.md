# SkillGauge

Employee MCQ assessment system for live, in-room internal training.

- **Stack:** Next.js 14 (App Router), TypeScript, Tailwind CSS, Supabase (PostgreSQL, Auth, Realtime), Vercel.
- **Portals:** Admin (`/admin`) on desktop; Employee PWA (`/join`, `/employee/login`, `/employee/dashboard`, `/exam/[sessionId]`) on mobile.

## 1. Local Setup
```bash
npm install
cp .env.example .env.local   # fill in Supabase URL, anon key, service role key, SESSION_HASH_SECRET, CRON_SECRET
npm run typecheck
npm test
npm run dev                  # http://localhost:3000
```

## 2. Supabase Setup & Migrations
1. Create or restore the Supabase project (`skillgauge`).
2. Run migrations in order via Supabase SQL Editor or `supabase db push`:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_exam_engine.sql`
3. Create the first Super Admin (set temporary `ADMIN_INITIAL_PASSWORD` in `.env.local`, then remove it after):
   ```bash
   npm run create-admin -- you@example.com "Your Name" super_admin
   ```

## 3. Vercel Deployment & Cron
1. Connect GitHub repo `sranjeit/skillgauge` (`main` auto-deploys).
2. Configure Production Environment Variables (mark server secrets **Sensitive**):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_APP_URL` (`https://myskillgauge.vercel.app`)
   - `SUPABASE_SERVICE_ROLE_KEY` (**Sensitive**)
   - `SESSION_HASH_SECRET` (**Sensitive**, 64-char random hex)
   - `CRON_SECRET` (**Sensitive**, random secret for `/api/cron/sweep`)
3. `vercel.json` schedules `/api/cron/sweep` daily at `02:00 UTC` (auto-submits expired attempts, purges expired QR secrets, enforces 90-day retention on `passcode_attempts` and `join_attempts`).
4. Verify live health: `GET /api/health` → `200 {"status":"ok"}`.

## 4. Backup & Restore Procedure (Supabase)
- **Automated backups:** Enable Daily Backups (or Point-in-Time Recovery on Pro) in Supabase Dashboard → Project Settings → Database → Backups.
- **Manual logical backup (before schema changes):**
  ```bash
  pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" > skillgauge_$(date +%Y%m%d).dump
  ```
  Store encrypted off-repo (never commit `.dump` or CSV/XLSX employee data).
- **Restore to a scratch project first:**
  ```bash
  pg_restore --clean --if-exists --no-owner --no-privileges -d "$SCRATCH_DATABASE_URL" skillgauge_YYYYMMDD.dump
  ```
  Verify row counts (`employees`, `exams`, `questions`, `exam_results`, `exam_clearances`) and RLS enabled on all `public` tables before restoring to production.

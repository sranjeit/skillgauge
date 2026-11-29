# SkillGauge – Phase 1 Foundation

Employee MCQ examination system. This package contains Phase 1 only:
project setup, database schema, admin login with role checks, admin and
employee shells, PWA basics. Later phases add the modules listed in the spec.

## 1. Requirements
- Node.js 20 LTS or newer
- A Supabase project (free to start)
- A Vercel account (free to start)
- A GitHub private repository (optional but recommended)

## 2. Supabase setup
1. Create a Supabase project. Note the project URL, anon key and service role key
   (Project Settings → API).
2. Open SQL Editor and run `supabase/migrations/0001_initial_schema.sql` once.
3. Enable MFA for admins in Authentication settings if your plan supports it.

## 3. Local setup
```bash
npm install
cp .env.example .env.local      # then fill in real values
npm run typecheck
npm run dev                     # http://localhost:3000
```
Add to `.env.local` a temporary `ADMIN_INITIAL_PASSWORD=` (12+ characters) for
creating the first admin.

## 4. Create the first admin
```bash
npm run create-admin -- you@example.com "Your Name" super_admin
```
Sign in at `/admin/login`, then change the password from Supabase Auth.
Remove `ADMIN_INITIAL_PASSWORD` from `.env.local` afterwards.

## 5. Deploy to Vercel
1. Push the project to a private GitHub repository (do not commit `.env.local`).
2. In Vercel, import the repository.
3. Add the variables from `.env.example` in Vercel → Settings → Environment Variables.
   `SUPABASE_SERVICE_ROLE_KEY` and `SESSION_HASH_SECRET` must be marked
   Sensitive and used only in server code.
4. Set `NEXT_PUBLIC_APP_URL` to your Vercel URL.
5. Deploy. Check `/api/health` returns `{"status":"ok"}`.

## 6. Before real employee data
- Add two PNG icons in `public/icons/` (see README in that folder).
- Use dummy data only until the security checklist is complete.
- Do not commit `data/` or any Excel/CSV containing employee information.

## Folder layout
- `app/admin/` – admin portal (desktop)
- `app/join/` – employee portal shell (mobile PWA)
- `lib/supabase/` – Supabase clients (browser, server session, service role)
- `lib/auth/admin.ts` – server-side admin role check
- `supabase/migrations/` – SQL migrations, run in order
- `templates/` – sample Excel/CSV import formats (create .xlsx from these)
- `scripts/create-admin.mjs` – first admin creation

## Phase 2: Employee and Department Master
- **Departments**: Access at `/admin/departments` to view, create, edit, and toggle active status. Includes employee count per department.
- **Employees**: Access at `/admin/employees` for search, filtering, pagination, manual creation, and editing.
- **Excel Import**: Access at `/admin/employees/import` to upload `.xlsx` files with columns `Employee Name | Mobile Number | Department`. Provides an interactive validation preview, classification (`New`, `Update`, `Duplicate-in-file`, `Invalid`), and optional existing record updates.
- **Excel Export**: Export filtered employee lists with role-based mobile number masking (unmasked for `super_admin`, masked for `coordinator`).
- **Tests**: Run `npm test` to execute Vitest unit and integration suites.

## Known Phase 1 & 2 limits
- Dashboard statistics, question bank, examination setup, live sessions, and results modules are placeholders (scheduled for Phase 3+).
- Join flow is disabled until Phase 4.

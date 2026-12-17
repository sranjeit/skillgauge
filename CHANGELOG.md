# Changelog

## 1.2.0 – UI Batches B–H: Full Professional UI Across Employee & Admin Portals
- Batch B: Rebuilt `/join` (all branches, waiting room, pre-start rules), `/exam/[sessionId]`, `/employee/dashboard`, and `/employee/result/[attemptId]` (+ `GET /api/employee/results/[attemptId]`).
- Batch C: Added `GET /api/admin/dashboard`, rebuilt `/admin` with 9 metric tiles and 4 Recharts charts (navy/sky palette), `/admin/departments`, `/admin/employees` (passcode status + one-time 4-digit temp code modal), and `/admin/employees/import` (4-step stepper).
- Batch D: Added `GET /api/admin/exams/[id]`, rebuilt `/admin/exams`, `/admin/exams/new`, and 4-tab `/admin/exams/[id]` (Settings, Questions with employee preview & Excel import, Sessions, History).
- Batch E: Added `/admin/exam-setup`, rebuilt `/admin/sessions`, `/admin/sessions/[id]` (Ready QR + full-screen projector QR + start/cancel dialogs), and `/admin/sessions/[id]/approvals` (filter tabs, latecomer search, reject reason).
- Batch F: Polished `/admin/live/[sessionId]` projector & after-exam hero view; added `/admin/monitoring/[sessionId]` with 30s heartbeat disconnect pill and Close session.
- Batch G & H: Added `/admin/overrides`, rebuilt `/admin/reports` (4 tabs, Excel export confirmation, inline manual correction), enhanced `/api/admin/settings` & `/admin/settings` (global defaults + Super Admin account management).

## 1.1.0 – UI Batch A: Design System, Shells & Auth Pages
- Added `lib/design/tokens.ts`, self-hosted Inter (`@fontsource/inter`), `lucide-react`, and shared `components/ui/*` + `components/shell/*` (`AdminShell`, `EmployeeShell`).
- Rebuilt `/admin/login` (split navy layout), `/employee/login`, `/employee/passcode/change`, `/offline`, `404`, and `500` pages; saved 390px and 1440px screenshots in `docs/screenshots/batch-a/`.

## 1.0.0 – Phase 7: PWA, Hardening, Load Testing & Documentation
- Generated 192px, 512px, and 512px maskable PWA PNG icons and updated `public/manifest.webmanifest`.
- Verified RLS and server-only table/RPC privilege isolation on scratch Supabase project.
- Ran 100-participant load test (1,000 atomic answer submissions, strict top-10 leaderboard cap).
- Updated `README.md` with full setup, Vercel env/cron guide, and Supabase backup & restore procedure; audited git history for secret values.

## 0.8.0 – Phase 6: Employee Dashboard, Overrides, Corrections, Reports & Settings
- Built full `/employee/dashboard` + `GET /api/employee/dashboard` (distinct exams taken, pending exams with cooldowns, best per exam, past attempts).
- Added Overrides API (`/api/admin/overrides`), Manual Result Correction API (`/api/admin/results/correct`), Reports & Excel Export (`/admin/reports`, `/api/admin/reports*`), and Super Admin Global Settings (`/admin/settings`, `/api/admin/settings`).

## 0.7.0 – Phase 5: Big Screen & After-Exam Summary
- Added `GET /api/admin/sessions/[id]/leaderboard` backed by `get_session_live_leaderboard` and `get_session_after_exam_summary` (strict Top-20% / max-10 privacy boundary).
- Built projector-ready `/admin/live/[sessionId]` with server-anchored elapsed timer (green/amber/red bands), animated Top-20% bars, unlabelled fixed-height lower bars, dark/light theme toggle, and After-Exam summary with All-Time Best (score + holder name).

## 0.6.0 – Phase 4: Start, Exam Engine, Expiry Sweep & Monitoring
- Added Start confirmation modal (editable duration) and Close Session button in `/admin/sessions/[id]`, plus live participant monitoring table with 30s heartbeat disconnect detection.
- Built server-timed mobile exam engine (`/exam/[sessionId]`, `/api/exam/state`, `/api/exam/answer`, `/api/exam/submit`) with shuffled options mapped server-side, zero answer leakage, refresh-safe state restoration, Submit confirmation, and Result screen.
- Added `/api/cron/sweep` + `vercel.json` daily cron for expired attempt auto-submit and 90-day telemetry retention.

## 0.5.0 – Phase 3: Sessions, QR, Employee Join, Approvals & Passcode Resets
- Added Sessions CRUD & Ready screen (`/admin/sessions`, `/admin/sessions/[id]`) with QR code, 6-char fallback code, full-screen projector view, live approval table, Approve All, Reject with reason, Add Latecomer, and Cancel.
- Built mobile PWA `/join` flow (QR/code entry, new self-registration, pre-imported initial passcode setup, existing login + forced temp-code reset, waiting room, pre-start rules).
- Added outside-the-room `/employee/login`, `/employee/dashboard` shell, and admin Reset PIN temporary code modal (24h single-use).

## 0.4.0 – Phase 2: Exams & Question Banks
- Added Exams CRUD (`/admin/exams`, `/api/admin/exams`) with per-exam settings, department applicability, and active question counts.
- Added Question Bank CRUD, employee preview, Excel import (preview + confirm, 5 MB / 2,000 rows, dedupe_key), template download, and Excel export (`/admin/exams/[id]/questions`, `/api/admin/exams/[id]/questions*`).
- Initialized `employee_credentials` rows on admin employee creation and bulk import.

## 0.3.0 – Phase 1: Exam Engine Database Migration
- Added `supabase/migrations/0002_exam_engine.sql` (exams, exam_departments, credentials, sessions, telemetry, approvals, clearances, cooldowns, overrides, corrections, RLS, and 26 atomic server-only RPCs).
- Verified on scratch Supabase project (empty DB, legacy backfill, parallel lockout, parallel submit, submit vs. expiry sweep race, cleared skip, unused override, in-progress cancel).

## 0.2.1 – Phase 0: Audit fixes
- `/api/admin/*` return 401 JSON when signed out (`requireAdminApi`).
- Coordinators get masked mobiles in employees API responses.
- Added masking tests.

## 0.2.0 – Phase 2: Employee and Department Master
- **Departments Management (`/admin/departments`)**:
  - Full CRUD operations: list, create, edit, activate/deactivate departments.
  - Case-insensitive unique name validation and description support.
  - Live employee allocation counts per department.
  - Non-destructive deactivation (existing employee associations preserved).
- **Employees Management (`/admin/employees`)**:
  - Search by employee full name or 10-digit mobile number.
  - Filter by department and active status with server-side `.range()` pagination.
  - Add, edit, activate/deactivate employees.
  - Strictly limited fields: `full_name`, `mobile_number`, `department_id`, `is_active`, and `registered_at`.
- **Excel (.xlsx) Import (`/admin/employees/import`)**:
  - Requires columns: `Employee Name | Mobile Number | Department`.
  - Downloadable sample template (`/api/admin/employees/template`).
  - Pre-save validation and preview table classifying rows as `New`, `Update`, `Duplicate-in-file`, or `Invalid`.
  - Normalisation of mobile numbers (stripping formatting, `+91`, `91`, or leading `0`).
  - Optional update of existing records matching mobile numbers.
  - Max 5 MB upload size and up to 5,000 rows.
  - Metadata tracking in `employee_import_batches` without storing uploaded files.
- **Excel (.xlsx) Export (`/api/admin/employees/export`)**:
  - Respects active search and department/status filters.
  - Role-based mobile masking (`******XXXX`) for coordinators, unmasked for `super_admin`.
- **Audit Logging**:
  - Automatic audit logging for department create/edit/deactivate, employee create/edit/deactivate, import save, and export events.
- **Automated Tests**:
  - 14 Vitest unit and integration test cases covering mobile normalisation, validation, import classification, and authorization guards.

## 0.1.0 – Phase 1 Foundation
- Next.js (App Router) + TypeScript + Tailwind scaffold.
- Supabase schema migration 0001 with constraints, indexes, and RLS on all tables.
- Supabase browser, session-server and service-role clients.
- Admin login page, middleware session refresh, server-side role check.
- Admin navigation shell with placeholder pages.
- Employee join page shell and PWA manifest with a non-caching service worker.
- Security headers in next.config.mjs.
- Admin creation script and CSV import templates.

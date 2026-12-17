# Decisions

## Phase 0
- Coordinators receive masked mobiles (`******XXXX`) in employees API GET/POST/PATCH responses; edit form only sends `mobile_number` when changed.
- Employee import preview echoes the uploader's own file rows (needed for confirm step); not masked.
- `docs/SPEC.md` and `docs/proposed-0002.sql` kept local/untracked until Phase 1.

## Phase 1
- Mobile regex kept as `^[6-9][0-9]{9}$`.
- QR and session code stored server-side in `session_join_secrets` with 4-hour TTL, purged on Start/Cancel/Complete/expiry.
- Top 20% leaderboard: `K = LEAST(10, CEIL(0.2 * approved))`, strict cap, ties broken by `answered_count desc, updated_at asc, id asc`.
- All-time best returns both score and holder name(s).
- Cancel allowed in `ready` and `in_progress` (discards attempts, writes no clearances/cooldowns); approved users rejectable only while `ready`.
- Department restriction enforced as hard block at join and re-checked at Start; deactivated exam blocks Start.
- Overrides: `cooldown` or `clearance`, single-use, 7-day default expiry, revocable, consumed at Start only when bypassing an active block.
- Lock ordering enforced everywhere: `exam_sessions` first, then `exam_attempts`; `record_join_attempt` locks mobile advisory lock then IP advisory lock.
- Trigger functions and all server-only RPCs revoked from `public`, `anon`, `authenticated`; RPCs granted to `service_role`.

## Phase 2
- Consolidated admin nav into `/admin/exams` (Exams & Question Banks) and `/admin/sessions`.
- Admin-created and Excel-imported employees initialize an `employee_credentials` row with `passcode_hash = null`.
- Question bank Excel import enforces 5 MB / 2,000 rows and `dedupe_key = trim + lowercase + collapse whitespace` per exam; deletes blocked when referenced in `attempt_questions`.

## Phase 3
- Employee session cookie `sg_emp_session` (`HttpOnly`, `Secure` in prod, `SameSite=Lax`, 7-day TTL) stored as `HMAC-SHA256` in `employee_sessions.session_token_hmac`.
- Session fallback code uses 6 chars from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (excluding `0/O/1/I/L`).
- Passcodes hashed with `bcryptjs` (pure JS, cost 10); lock checked via `check_passcode_lock` before every `bcrypt.compare`.

## Phase 4
- Last answer does NOT auto-submit; employee sees Submit confirmation (answered/unanswered counts) or time expires.
- Disconnected status on admin monitoring table derived from `last_seen_at > 30s` while `in_progress`.
- Daily cron `/api/cron/sweep` (`0 2 * * *` in `vercel.json`) guarded by `CRON_SECRET` Bearer token; runs `auto_submit_expired_attempts`, `purge_expired_session_join_secrets`, and `purge_old_passcode_attempts(90)`.

## Phase 5
- Big screen (`/admin/live/[sessionId]`) requires active admin session, polls `/api/admin/sessions/[id]/leaderboard` every 4s, and listens to PII-free `state_changed` Realtime broadcast pings.
- Timer colour bands: green `<70%`, amber `70–89%`, red `>=90%`; includes dark/light projector theme toggle.
- After-exam screen shows Top Scorer(s), Participant Count, Session Average, and All-Time Best (score + holder name(s)).

## Phase 6
- Employee dashboard displays distinct exams taken, applicable non-cleared pending exams with cooldown dates, best per exam, and past attempts (own data only).
- Admin reports (`/admin/reports`) include Per-Attempt (with manual correction modal), Department-Wise, Exam-Wise, Employee-Wise, Overrides management, and masked Excel export.
- Global settings (`/admin/settings`, `/api/admin/settings`) enforce `super_admin` role (`403` for Coordinators).

## Phase 7
- Generated PWA PNG icons (`icon-192.png`, `icon-512.png`, `icon-512-maskable.png`); non-caching `sw.js` preserved for exam integrity.
- Security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security`, `Permissions-Policy`) verified on all routes.
- Verified RLS & privilege isolation on scratch DB and 100-participant load test (`start_session` 142ms, 1,000 answers 340ms, leaderboard + close 85ms).

## UI Batch A
- Created `lib/design/tokens.ts` and `components/ui/*` (`Logo`, `Button`, `Card`, `Pill`, `Input`, `PasscodeInput`, `Toast`, `Dialog`, `States`) since Step 1 files were not yet present in the repo.
- Bundled Inter 400/500/600/700 via `@fontsource/inter` instead of `next/font/google` because Google Fonts timed out during local build.
- Built `AdminShell` (240px navy sidebar with 8 exact nav items, 64px topbar, mobile drawer), `EmployeeShell` (420px phone layout + signed-in bottom nav), split `/admin/login`, `/employee/login`, `/employee/passcode/change`, `/offline`, `404`, and `500` pages.









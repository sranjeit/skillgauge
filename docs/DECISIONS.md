# Decisions

## Phase 0
- Coordinators receive masked mobiles (`******XXXX`) in employees API GET/POST/PATCH responses; edit form only sends `mobile_number` when changed.
- Employee import preview echoes the uploader's own file rows (needed for confirm step); not masked.
- `docs/SPEC.md` and `docs/proposed-0002.sql` kept local/untracked until Phase 1.

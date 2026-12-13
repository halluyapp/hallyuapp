# Hallyu — Repair Log (session 2026-12-13)

## Database (applied live to Supabase, also committed as a migration)
- `supabase/migrations/20261213000000_116_operator_actor_and_grant_hardening.sql`
  - `p_actor` honoured only for the service role; NULL-role bypass closed.
  - Execute revoked from anon/PUBLIC on the Nari admin helpers; internal helpers made service-role only.
  - Verified: anon has no execute; a signed-in non-admin spoofing an admin id gets `forbidden` (test run inside a rolled-back transaction, no data touched).
  - Rollback: `grant execute on function ... to anon, authenticated;` and restore previous bodies from migration history.

## App code
- `lib/fandoms.ts` — `isMislabelledWorld`, `reconcileWorldFormat`; `isValidWorldDrama` rejects contradictory labels.
- `lib/api/serverCatalog.ts` — catalogue rows reconciled to the right world before display.
- `scripts/test-production-audit.mjs` — tests updated to the open catalogue + re-filing cases.
- `scripts/verify-backend-surface.mjs` — understands any `$tag$` SQL quoting.
- `supabase/types/database.ts` — `tropes` table and `titles.tropes`.

## Checks run after the changes (all pass)
typecheck, lint, test:audit, test:db-types, test:backend-surface, test:sql, test:signatures, test:auth-repairs, test:stabilization, test:engagement-feed, test:operator, test:secrets, test:realtime.

## Earlier this week (already pushed)
Deleted-post reconciliation; Google sign-in via Supabase OAuth; GitHub Pages deploy made manual; notification delete/detail (mig. 107); DM images (mig. 108); Nari mention capture (106) and tag boundaries (109); save-as-image and feed follow.

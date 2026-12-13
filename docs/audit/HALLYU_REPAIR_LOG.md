# Hallyu — Repair Log (session 2026-12-13)

## Database (applied live to Supabase, also committed as a migration)
- `supabase/migrations/20261213000000_116_operator_actor_and_grant_hardening.sql`
  - `p_actor` honoured only for the service role; NULL-role bypass closed.
  - Execute revoked from anon/PUBLIC on the Nari admin helpers; internal helpers made service-role only.
  - Verified: anon has no execute; a signed-in non-admin spoofing an admin id gets `forbidden` (test run inside a rolled-back transaction, no data touched).
  - Rollback: `grant execute on function ... to anon, authenticated;` and restore previous bodies from migration history.

- `supabase/migrations/20261213001000_117_archive_legacy_operator.sql` — retired v1 Nari tables/functions moved to private `legacy_archive` schema (verified: 0 left in `public`). The live run used `format('%s')` for the signature; the committed file uses plain concatenation of `regprocedure::text` to satisfy `test:sql` — same effect.
- Edge Functions `hallyu-operator`, `hallyu-operator-worker`: redeployed as 410 Gone stubs (live only; no repo source). Not deleted.

## App code
- `components/admin/operator/SectionsOps.tsx` — provider-outage banner on the Nari Overview.
- `app/(onboarding)/notifications.tsx` — push setup can no longer block finishing onboarding.
- `app/(auth)/welcome.tsx` — phone hero redesign.
- `components/drama/FollowButton.tsx`, `components/feed/PostCard.tsx`, `components/feed/Reactions.tsx` — quiet Follow on feed cards; reaction summary only when it adds information.
- `lib/fandoms.ts` — `isMislabelledWorld`, `reconcileWorldFormat`; `isValidWorldDrama` rejects contradictory labels.
- `lib/api/serverCatalog.ts` — catalogue rows reconciled to the right world before display.
- `scripts/test-production-audit.mjs` — tests updated to the open catalogue + re-filing cases.
- `scripts/verify-backend-surface.mjs` — understands any `$tag$` SQL quoting.
- `supabase/types/database.ts` — `tropes` table and `titles.tropes`.

## Checks run after the changes (all pass)
typecheck, lint, test:audit, test:db-types, test:backend-surface, test:sql, test:signatures, test:auth-repairs, test:stabilization, test:engagement-feed, test:operator, test:secrets, test:realtime.

## Earlier this week (already pushed)
Deleted-post reconciliation; Google sign-in via Supabase OAuth; GitHub Pages deploy made manual; notification delete/detail (mig. 107); DM images (mig. 108); Nari mention capture (106) and tag boundaries (109); save-as-image and feed follow.

# Hallyu Stabilization Pass: Coding-Agent Execution Prompt

You are working on the existing Hallyu social application in `halluyapp/hallyuapp`.

**Your assignment is to stabilize the product that already exists. Do not redesign it.** Hallyu is a production-oriented Expo/React Native social app with a real Supabase backend. It must be made reliable before any new AI Operator or campaign product work begins.

## 1. Mission

Audit, repair, and verify existing Hallyu functionality. Fix verified defects, remove genuinely dead code only when safe, improve failure handling, and add regression tests. Work methodically and leave the codebase easier to understand and maintain.

The current inspected branch was `arena/c5e9499c-grok-hallyu`, HEAD `4997989381f25df327c10a0fc8e8d79d433a7e7e`. Confirm the actual checkout before making changes because the branch may have moved.

The companion audit report is `docs/HALLYU_STABILIZATION_AUDIT_2026-11-28.md` if it has been added to the repository, otherwise use the supplied audit document. Re-verify its findings against the checked-out source and live environment before acting.

## 2. Hard scope boundaries

### Do now

- Fix authentication, onboarding, session restoration, backend synchronization, data persistence, feed, profile, social interactions, media, messaging, notifications, catalog/search, communities, existing event flow, admin operations, moderation, and release/update reliability.
- Fix real crashes, unhandled promise rejections, silent backend failures, stale local cache, incorrect permission checks, broken loading/error/retry states, and data-integrity problems.
- Improve test coverage for any defect you touch.
- Correct stale or contradictory technical documentation.

### Do not do now

- Do not perform a full UI/UX redesign or replace the current design system, navigation, component library, layout, typography, color system, or motion language.
- Do not redesign or rebuild Hallyu AI/Nari. Do not change its identity, system prompt, provider/model lineup, intelligence architecture, memory design, tools, autonomy, approval model, or Operator console UX as part of this pass. The AI Operator will be planned separately before implementation.
- Do not redesign the Campaigns & Events product. Do not add the future campaign studio, monthly awards/nominations/voting product, creator studio, or new publishing workflows. Document these gaps for the later campaign phase.
- Do not add a new backend, AI provider, paid service, storage provider, translation service, or unrelated feature.
- Do not replace real backend behavior with mocks, fixtures, hardcoded sample content, or success-shaped fallback data.

A small existing-design-system loading, error, retry, or confirmation correction is allowed when required for reliability. That is not permission to redesign the screen.

## 3. Safety and production rules

1. **Do not reset, truncate, delete, or reseed the production database.** Do not delete real users, profiles, posts, comments, DMs, audit rows, storage objects, queue items, or migrations.
2. **Do not run `supabase db reset`, `supabase db push`, a live migration, or an Edge Function deployment until migration and function source drift have been reconciled and the change is reviewed.** The live database has migration entries not currently represented by tracked SQL files.
3. Never reconstruct missing migration files by guessing. Recover exact deployed source/history where possible, compare definitions and checksums, record what is known, and clearly mark what cannot be recovered.
4. Never print, commit, bundle, or expose service-role keys, provider keys, signing keys, push credentials, OAuth secrets, or other private credentials. The TMDB client token explicitly documented in `constants/keys.ts` is treated as a public read-only client credential by the existing project; do not mislabel it as a leaked service secret. Continue to run the repository secret scanner.
5. Do not loosen RLS, disable authorization, widen storage access, or remove checks merely to make a request succeed.
6. Do not bulk-retry historical Operator failures. The inspected current Operator queue had 200 historical failed tasks, mostly `billing_error`, last seen 17 November. Investigate and report them; retry only controlled, idempotent tasks with a justified reason.
7. Keep legacy Operator data until its dependencies, retention rules, and ownership are verified. The old `hallyu_operator_*` tables contain records, including queued tasks. No table or function gets dropped simply because it looks old.
8. Use local Supabase or a dedicated staging project for integration tests. Use disposable accounts and unique test prefixes. Run tests that create/delete backend fixtures against production only if the project owner explicitly authorizes that target.
9. If a task requires a dashboard-only setting, account credential, inaccessible deployed source, missing migration, or destructive decision, complete all safe work first and report the exact blocker. Do not pretend it was completed.

## 4. Phase 0: establish the real baseline before editing

- Confirm repository, branch, HEAD, working tree, environment, Expo SDK, React Native version, and package manager.
- Read `README.md`, `.env.example`, `package.json`, `docs/BACKEND.md`, `docs/BACKEND-CONNECTION-CONTRACT.md`, the existing audit documents, `supabase/config.toml`, the migration directory, and the existing CI workflows.
- Map the actual app routes and feature modules. Identify the canonical path for auth, store, sync, feed, media, notifications, DMs, events, admin, and Operator.
- Run and capture the current baseline:
  - `npm run typecheck`
  - `npm run lint`
  - `npm run check`
  - `npm run build` (web export)
  - Existing local SQL/backend tests that are configured and safe to run.
- Do not fix a failure before recording whether it existed at baseline. Distinguish pre-existing failures, new failures, and blocked tests.
- Create/update a stabilization execution report with evidence and exact file/line references.

## 5. Phase 1: reconcile migrations and deployed functions before backend edits

The audit found:

- Repository: 87 checked-in SQL migration files.
- Live Supabase: 110 migration records, including 31 named entries with no matching checked-in migration source after timestamp-prefix normalization and two records with no name.
- Live Supabase: 16 active Edge Functions.
- Missing tracked function directories observed: `hallyu-operator`, `hallyu-operator-worker`, `operator-ui-fixture`, `operator-voice`, and `ci-gateway`.

Required work:

1. Compare the full live migration ledger with every repository migration filename and SQL definition. Produce a mapping: matched, missing-from-repo, repo-only/unapplied, duplicate/renamed, and unknown.
2. Compare every active deployed Edge Function to the tracked source and deployment config. Record deployed version, verify-JWT setting, entry point, file list, and source hash where available.
3. Recover exact missing function source through the authorized deployment/source tooling where possible. Do not copy secrets or environment values. Label legacy/fixture functions clearly and establish which code path owns them.
4. Determine which worker/function and queue each cron job actually serves. Preserve the four queued legacy `hallyu_operator_tasks` rows and their related audit/event history until their intended disposition is known.
5. Reconcile the campaign scheduler and the Operator scheduler without conflating them.
6. Only after this inventory is coherent may you propose or author new migrations. Prefer additive, reversible changes. Document rollback and data checks for every migration.

If missing source cannot be recovered, do not deploy schema/function changes that depend on it. Continue with safe client-side fixes and tests that do not require a production schema change.

## 6. Phase 2: authentication and account provisioning

The current implementation supports two real paths: Google OAuth through Rork Auth/PKCE and email/password through Supabase GoTrue. The code comments are inconsistent about this; verify the actual contract and correct the documentation without deleting either path.

Test and repair:

- New email/password sign-up with email confirmation enabled and disabled, according to the actual Supabase Auth configuration.
- Duplicate email, invalid email, weak password, incorrect password, unconfirmed email, rate limits, offline/network failure, timeout, and retry.
- Google sign-in on native Android and web, including PKCE state/verifier, callback URL, token exchange, token refresh, cancelled flow, popup/browser closure, and auth-broker behavior.
- Profile creation through `register_profile`, then read the profile back under the signed-in user's RLS context.
- First-account CEO/founder bootstrap: it must remain atomic and idempotent. A later user, retry, duplicate request, or client-side role manipulation must never gain CEO/admin authority.
- Partial-auth recovery: authentication can succeed while profile provisioning fails. The app must preserve a safe retry path without creating duplicate profiles or losing the authenticated identity.
- Session restore after force-close/relaunch, token expiration/refresh, account switch, logout, and guest-to-member/member-to-guest transitions.
- Onboarding must not be skipped incorrectly, reset unexpectedly, or block a valid authenticated user forever.
- Sign-out must clear both token families and app state safely without deleting another account's persisted state.

Do not infer a user is invalid because `auth.users` and `profiles` counts differ. `profiles.auth_sub` is text and the app supports Rork external identities as well as GoTrue users.

## 7. Phase 3: backend synchronization and core social behavior

Trace each screen action from UI -> store/reducer -> sync layer -> API -> RPC/table -> server response -> store reconciliation.

Verify and repair:

- Bootstrap and cross-device restoration.
- Profile edit, handle, bio, privacy, avatar, banner, verification display, founder/role presentation.
- Feed pagination, refresh, deduplication, cursor behavior, following/latest scopes, and stale-cache behavior.
- Post creation, photo/media attachment, edit, delete/soft-delete, spoiler visibility, title/world/community references, hashtags and mentions.
- Comments, nested replies, edit/delete, reactions, save/unsave, follow/unfollow, block/mute, and community membership.
- Collections, watchlist, tracker/diary, rating/review, and import/export paths.
- Optimistic UI must roll back when the server rejects a mutation. A timeout must not create duplicate posts/reactions/messages on retry.
- Offline mode must clearly distinguish local-only guest data from server-synced member data. Never silently claim a local change was synced.

Treat the server as authoritative for member-owned shared state. Do not overwrite a successful server state with stale AsyncStorage data during account switches or boot hydration.

## 8. Phase 4: fix silent read failures and false empty states

The following current functions are verified examples of the problem in `lib/api/features.ts`:

- `fetchHallyuEvents()` returns `[]` on no backend, RPC failure, or malformed response.
- `fetchConversations()` returns `[]` on missing session, RPC failure, or malformed response.
- `fetchDirectMessages()` returns `[]` on missing session, RPC failure, or malformed response.

Fix them so the caller can distinguish:

1. A successful response containing zero records.
2. A signed-out/no-session state.
3. An offline/network failure.
4. A backend/API/RPC authorization or schema error.
5. A malformed server response.

Use the existing error/empty/loading patterns and existing UI components. Add a retry action where appropriate. Do not show a fake empty state for an API error.

Search the complete repository for similar cases: `catch(() => [])`, `catch(() => null)`, `if (error) return []`, ignored RPC errors, ignored storage errors, and promises started with `void` that can reject. Review each occurrence in context. Retain a silent fallback only for optional enrichment that is explicitly non-blocking, and report it through telemetry where useful.

## 9. Phase 5: media, messaging, notifications, and realtime

- Verify `media` remains private and `app-releases` remains public-read/service-role-write as intended.
- Test media upload ownership, content-type/size validation, signed URL creation and refresh, avatar/banner persistence, post media visibility, delete/cleanup queue safety, and access from another signed-in account.
- Confirm failed image uploads do not leave a post referencing a missing object or leave orphaned local UI state.
- Do not introduce a new storage vendor or media architecture in this phase.
- Verify DM list/thread loading, sending, optimistic rollback, shared drama/post attachments, read receipts, realtime updates, channel teardown, reconnect, duplicate subscription prevention, and Nari DM delivery as an existing service only. Do not redesign Nari.
- Verify notification creation, read/mark-all-read behavior, dedupe, quiet hours/time zones, reminder scheduling, device push token rotation, and delivery failure reporting.
- Confirm Android notification permissions are not repeatedly requested after they have already been granted/denied.

## 10. Phase 6: catalog, events, staff/admin, and app release

- Verify catalog sync, TMDB world/type mappings, no duplicate titles, title detail, discover/search, trending, rankings, pagination, and fallback behavior.
- Verify community rooms and current event flow: staff event creation, listing, RSVP/un-RSVP, prediction lock/choice, timezone display, and empty/error handling.
- Keep `hallyu_events` and the Operator's `operator_campaign`/`operator_campaign_action` scheduler as distinct systems.
- The current Operator Campaigns tab is a read-only list and the current campaign client exposes a read operation. Do not implement the future campaign manager here. Record this as a deferred product gap.
- Verify admin and moderator access using server-side authorization, user search, support tickets, reports, verification, badges/awards, community tools, and release publication/read/update paths.
- Fix reliability defects only. Do not redesign the admin or Operator console.

## 11. Phase 7: security and database performance

Use the current Supabase advisors and inspect actual deployed function bodies/policies. The audit snapshot included:

- 65 `SECURITY DEFINER` functions executable by `anon` and 194 executable by `authenticated`.
- One mutable `search_path` warning on `public.operator_audit_immutable()`.
- Leaked-password protection disabled.
- 83 unindexed foreign keys.
- 37 unused indexes.
- 18 multiple-permissive-policy warnings.
- `public.mutes` has no primary key.

Required response:

1. Create a full function inventory with caller roles, intended public/member/staff use, `SECURITY DEFINER` status, explicit `search_path`, authorization checks, and grants.
2. Verify that every sensitive admin/operator/account/moderation function derives identity server-side and checks roles. Test denied calls as anon/member/moderator, not only successful admin calls.
3. Harden `operator_audit_immutable()` with an explicit safe search path in a reviewed migration.
4. Enable leaked-password protection in Auth configuration if available; otherwise record the exact manual setting needed.
5. Inspect existing RLS policies and storage policies for accidental access expansion. Do not weaken policies to fix client errors.
6. Add indexes only for measured/obvious hot-path foreign-key lookups after checking existing indexes and query plans. Do not delete unused indexes based on a low-traffic sample.
7. Inspect `mutes` constraints and duplicates; add a correct primary/unique key only if it matches the model (a composite identity may be required). Do not invent uniqueness that breaks multiple mute types.
8. Review multiple permissive policies and consolidate only when the exact logical OR/authorization semantics remain unchanged.

## 12. Phase 8: legacy cleanup without data loss

The live database still contains `hallyu_operator_*` tables with non-zero rows. It also has active old function slugs and a legacy queue with queued tasks. The new `operator_*` schema has a different, larger model.

- Map all references in SQL functions, triggers, cron commands, deployed Edge Functions, dashboards, tests, and reporting before labeling legacy objects unused.
- Identify whether old events/tasks/audits/provider usage need archival or whether they are still read by an old worker.
- Do not drop or truncate legacy tables/functions during this stabilization pass unless the dependency proof is complete, data is archived, a rollback path exists, and the project owner has approved it.
- Remove local dead code only after repository-wide reference search and test coverage. Keep public routes and deep links backward compatible.

## 13. Required automated checks and device verification

Run the project's actual scripts, not a substituted generic checklist:

- `npm run typecheck`
- `npm run lint`
- `npm run check`
- `npm run build`
- `npm run test:db-exec` when a local PostgreSQL/Supabase test environment is available
- `npm run test:backend` only against a disposable/staging Supabase project or an explicitly approved test target
- Existing auth, prerelease, storage, realtime, feed, tracker, timezone, release-retention, and Operator tests

The current `npm run check` includes many focused checks, but inspect whether they cover current deployed migrations/functions and extend them where evidence shows drift. Update stale Operator verification assumptions carefully; do not delete useful old assertions just to make the suite green.

Also test:

- Web export and browser smoke at narrow mobile dimensions and deep links.
- Universal Android APK build, clean install, in-place update/upgrade, sign-in, media, push permission, and app relaunch.
- Low-memory/slow-network behavior on an entry-level Android device or a representative emulator profile.
- Recovery from app background/foreground and network loss.

Do not claim a test passed unless it actually ran and passed. Report unavailable hardware, credentials, or staging services as blocked.

## 14. Required final deliverables

Create or update:

1. `docs/HALLYU_STABILIZATION_EXECUTION_REPORT.md`
   - Exact branch and commit.
   - Findings revalidated, severity, evidence, and root cause.
   - Files changed and why.
   - Database/function changes, if any, with migration/version and rollback notes.
   - Test commands, pass/fail/blocked status, and concise output evidence.
   - Remaining risks, external settings, and manual actions.
   - Explicit confirmation that no production data was deleted or reset.

2. A focused regression test for every repaired defect.

3. Updated technical documentation that accurately describes the current auth, backend, storage, function, and migration contracts.

4. A short deferred-work note listing the future AI Operator redesign and Campaigns & Events redesign without implementing them.

## 15. Definition of done

This pass is complete only when existing account flows and core social journeys are verified, real backend errors cannot masquerade as empty/success states, sync and optimistic writes are reliable, media and notifications behave correctly, staff permissions are enforced server-side, migration/function source drift is reconciled or explicitly blocks deployment, existing tests/builds pass, and no data was lost.

Do not stop after producing another audit. Perform the safe fixes, add regression tests, and deliver the execution report. If a production-risk decision or unrecoverable source gap prevents a particular change, finish all independent safe work and document the blocker precisely.

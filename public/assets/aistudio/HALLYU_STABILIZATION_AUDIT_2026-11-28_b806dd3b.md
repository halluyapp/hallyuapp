# Hallyu Stabilization Audit

**Audit date:** 28 November 2026  
**Repository:** `halluyapp/hallyuapp`  
**Inspected branch:** `arena/c5e9499c-grok-hallyu`  
**Inspected HEAD:** `4997989381f25df327c10a0fc8e8d79d433a7e7e`  
**Live Supabase project inspected:** `ltyymanoidagwsapgiql` (`rork-za3mp0mb7b2ipipxalav`, `us-east-1`)  
**Mode:** Read-only source review and read-only production metadata/schema inspection. No repository code, database rows, migrations, functions, storage objects, or deployment settings were changed.

## 1. Executive assessment

Hallyu is a substantial Expo/React Native social product, not a small prototype. It has authentication and onboarding, a server-backed social graph, posts and comments, direct messages, notifications, catalog/search, collections, communities, watch tracking, media storage, staff/admin tools, release management, and an AI Operator. The repository also contains a large test suite and database verification scripts.

The live Supabase project currently reports `ACTIVE_HEALTHY`; all 97 public tables inspected have Row Level Security enabled; 16 Edge Functions are reported active; and the health advisor returned no health lints. Those are useful baseline signals, but they do **not** prove that the mobile app's user journeys work end to end.

The largest immediate risk is **source/deployment drift**. The live database reports 110 migration records, while the repository contains 87 SQL migration files. After normalizing the timestamp prefix, 31 named live migration entries do not have a matching migration source file in the repository; two additional live migration records have no name. Five active deployed Edge Functions also have no matching function directory in the repository. Do not run a production migration, reset, broad cleanup, or function deployment until these differences are reconciled.

There are also verified error-reporting defects in API reads, security-advisor warnings that require function-by-function review, old Operator data that must not be deleted casually, and an incomplete campaign management surface. The UI/UX redesign and the new AI Operator direction are intentionally outside this stabilization pass.

## 2. Findings and priority

| Priority | Finding | Evidence and required response |
|---|---|---|
| **P0 / release blocker** | Production migration history is not fully represented in the repository | Live Supabase reports 110 migration records; repository has 87 SQL files. Thirty-one named live migration entries do not match a tracked source file after timestamp-prefix normalization, and two records have no name. Reconcile the exact live migration history and recover/commit missing source before any schema deployment. Do not invent migration SQL or rewrite applied history. |
| **P1** | Deployed Edge Function source is incomplete in Git | Supabase reports 16 active functions. The repository has source directories for 11 deployable functions, while these active functions have no matching tracked source directory: `hallyu-operator`, `hallyu-operator-worker`, `operator-ui-fixture`, `operator-voice`, and `ci-gateway`. Compare deployed source to Git, recover exact source where permitted, record versions/hashes, and identify legacy functions before changing or disabling anything. |
| **P1** | API read failures can be shown as valid empty states | `lib/api/features.ts` returns `[]` when `list_hallyu_events`, `list_conversations`, or `list_direct_messages` fails, and also returns `[]` when there is no configured backend/session. A failed request can therefore look like “no events” or an empty DM view. Preserve a true empty array only after a successful response; distinguish no session, offline, backend failure, and genuinely empty results. Audit other API readers for the same pattern. |
| **P1** | A web deployment workflow has a recorded Nari acceptance failure | GitHub Actions run `44090174325` on 17 November 2026 failed at **Explicit Nari deployed UI acceptance**. Subsequent catalog, static/type/SQL/Vitest, export, browser verification, and deploy steps were skipped. A separate push deployment and Universal APK build earlier that day succeeded. Investigate the failed acceptance test and run it again; the log detail was not available through the connected repository view during this audit. |
| **P1** | Security-definer access needs a deliberate authorization audit | Supabase security advisors report 65 `SECURITY DEFINER` functions executable by `anon` and 194 executable by `authenticated`. Some may be intentionally public/read-only; the warning alone does not prove a vulnerability. Review every exposed function, classify intended caller roles, inspect body-level authorization and `search_path`, and test negative access as anonymous/member/moderator/admin/CEO. Do not blanket-revoke grants or convert functions without proving the product contract. |
| **P1** | One trigger function has mutable `search_path` | `public.operator_audit_immutable()` is flagged. Its deployed definition currently has no explicit `SET search_path`. Harden with a narrowly scoped migration after migration reconciliation, then test append-only behavior and audit insertion. |
| **P1 / auth** | Compromised-password protection is disabled in Supabase Auth | Supabase advisor reports `auth_leaked_password_protection` warning. Enable it in the Auth project configuration if the available control path supports it. If it requires dashboard action, record the exact manual action and leave it marked blocked rather than claiming it was changed. |
| **P2** | Legacy Operator schema and data remain beside the current Operator schema | Eight `hallyu_operator_*` tables remain. Inspected row counts include audit 38, config 1, conversations 5, events 36, provider usage 37, and tasks 38. These tables have RLS enabled but no client policies (default-deny from the API perspective). The legacy task table still has 4 queued and 1 failed task. Current `operator_*` tables also exist. Preserve this data and determine whether the old worker/functions or any reporting path still depend on it before archiving or dropping anything. |
| **P2** | Current Operator task history contains a large historical failure set | `operator_task` has 198 completed and 200 failed tasks, with no queued/retrying tasks in the inspected snapshot. The 200 failures are historical and last occurred on 17 November 2026. Failure codes: 184 `billing_error`, 12 `auth_error`, 2 `rate_limited`, 1 `budget_exhausted`, 1 `context_limit_exceeded`. The worker health row reported version 1.4.1, 376 processed tasks, a recent heartbeat, and `last_error = null`. Investigate historical billing/provider usage and retry semantics. Do not bulk-requeue old failures. |
| **P2** | Database performance and policy lints need triage | Advisors report 83 unindexed foreign keys, 37 unused indexes, 18 multiple-permissive-policy warnings, and one table (`public.mutes`) without a primary key. Prioritize hot-path foreign keys and review mutes' intended uniqueness before changing schema. Do not delete unused indexes based only on current usage statistics, and do not merge permissive policies without proving their combined authorization semantics. |
| **P2 / deferred product work** | Campaign management is not a complete management interface yet | `OperatorControlCentre` exposes a Campaigns tab that only fetches and displays campaign rows. `lib/api/operator.ts` currently exposes `campaigns()` as a read call, with no matching create/edit/close management methods in this client. Live `operator_campaign`, `operator_campaign_action`, `operator_post_draft`, `hallyu_events`, and RSVP tables were empty at inspection. A minute-level cron is active for campaign action/ballot sweeps. Record this as a separate Campaigns & Events phase; do not invent campaign CRUD or redesign it in this stabilization pass. |
| **P2** | Existing event creation and recurring campaign scheduling are different systems | `app/events.tsx` provides a separate live-event creation/RSVP/prediction flow; the Operator campaign scheduler uses `operator_campaign_action` and ballot sweep functions. Keep their responsibilities clear. Test the existing event path for reliability, but leave the full campaign product model for its later design phase. |
| **P3 / maintenance** | Some source comments and verification assumptions are stale | `lib/auth.tsx` and `lib/api/client.ts` contain comments describing Google-only authentication/no email-password backend flow, while the current code and sign-in/sign-up screens implement both Rork Google OAuth and Supabase email/password. `scripts/verify-operator.mjs` still checks the original 19-table core migration and older fixed tool expectations; it does not prove that all newer campaign, draft, ballot, voice, or deployed function paths are aligned. Update documentation and tests after verifying current behavior. |
| **P3 / maintenance** | The most recent full app build evidence is old | Last repository commit inspected is 17 November 2026. A scheduled backend verification passed on 23 November 2026, but the latest successful web deployment and Universal APK runs inspected were on 17 November. Run a fresh full CI/build/test gate before release. |

## 3. Verified healthy baseline signals

- Supabase project `ltyymanoidagwsapgiql` reports `ACTIVE_HEALTHY` with PostgreSQL 17.11.
- All 97 inspected public tables have RLS enabled.
- Supabase health advisor returned no health lints.
- Storage currently has a public `app-releases` bucket and a private `media` bucket. The inspected storage policies include public release reads, service-role release writes, and owner/moderator-controlled media writes/deletes plus authorized media reads. Preserve these boundaries.
- Three cron jobs are active: `hallyu-operator-tick` every minute, `hallyu-campaign-announcements` every minute, and `operator-memory-retention` daily at 03:17 UTC. The first runs `operator_scheduler_tick`; the campaign job runs action and ballot sweeps.
- Live profile role counts show one active CEO profile and seven active member profiles. Do not infer that `auth.users` and `profiles` row counts should match: `profiles.auth_sub` is text and the app supports Rork-issued external identities as well as GoTrue email sessions.
- The app already has substantial quality gates in `npm run check`, including typecheck, lint, auth repair tests, SQL/migration checks, backend surface checks, secret scanning, storage cleanup tests, realtime tests, and Operator checks.

## 4. Confirmed code-level behavior to fix

### 4.1 Do not turn backend errors into empty screens

In `lib/api/features.ts`:

- `fetchHallyuEvents()` returns `[]` for a missing Supabase client, RPC error, or non-array response.
- `fetchConversations()` returns `[]` for no session, RPC error, or non-array response.
- `fetchDirectMessages()` does the same.

This collapses several distinct states into one. Change these APIs to return a typed result or throw typed errors, then update their screens to show the existing design-system error/retry state. A successful response with zero records must still display a genuine empty state. Never fabricate demo content to hide a backend failure.

### 4.2 Review every other silent fallback

Audit all `catch(() => [])`, `catch(() => null)`, `if (error) return []`, and similar fallbacks in API modules and sync/adoption code. Some are deliberately non-critical enrichment paths (for example, optional avatars or community pulse); retain those only when the caller can safely proceed without the data and telemetry records the failure. A required read or write must not report success after it failed.

### 4.3 Keep optimistic mutations honest

Test post/comment creation, edit/delete, reactions, follows, saves, watchlist, notifications, profile updates, media uploads, and DMs with success, timeout, offline, expired token, and RLS-denied responses. The UI cache must reconcile with the server and roll back failed writes. Never replay non-idempotent writes after a timeout/401 unless the operation has a server-enforced idempotency key.

## 5. Scope boundaries for this pass

### Included

- Functional stability, crash/boot behavior, error handling, auth/session recovery, backend synchronization, data integrity, media/storage reliability, security fixes, test coverage, source/deployment alignment, and safe cleanup of genuinely unused code.
- Small loading/error/retry corrections using the existing design system where necessary to make failures visible.
- Documentation correction where it currently misrepresents the implementation.

### Explicitly excluded

- Full UI/UX redesign, visual-system replacement, new navigation, Liquid Glass treatment, or large layout changes.
- Rebuilding or redesigning Hallyu AI/Nari, changing its identity, model lineup, prompt architecture, tool system, autonomy model, or Operator console design. That is a separate planned project.
- Rebuilding the Campaigns & Events product model, adding the campaign editor, monthly awards flow, voting/nominations workflow, recurring campaign studio, or creator studio. Capture requirements and current gaps for the later phase.
- New paid services, new AI providers, new media vendors, or unrelated new features.

## 6. Required repair order

1. **Freeze and baseline.** Confirm branch/commit, preserve a clean working tree, run existing checks and record failures before changes.
2. **Reconcile source of truth.** Map the live migration history and active Edge Functions to repository source. Recover missing source exactly where possible. No production schema changes or function deployments until this is resolved.
3. **Stabilize authentication.** Verify Google OAuth/PKCE, email/password, verification/reset, first-profile provisioning, CEO bootstrap invariants, guest access, token refresh, sign-out, session restoration, onboarding, and retry after partial provisioning.
4. **Stabilize core data and sync.** Verify bootstrap, profile, avatar/banner, follows, feed, posts, comments/replies, reactions, collections, watchlist/diary, blocks/mutes, and cross-device state.
5. **Stabilize media and messaging.** Verify private media bucket upload, signed URL refresh, visibility/ownership rules, DMs, realtime subscription/teardown, read receipts, notifications, and push token paths.
6. **Stabilize discovery and secondary features.** Verify catalog/search/trending, communities, event list/create/RSVP/predictions, support/reporting, moderation, awards, and app release/update paths.
7. **Harden security and performance.** Review exposed definer functions and grants, fix the mutable search path, enable leaked-password protection, triage RLS policy warnings, index hot-path foreign keys, and resolve the `mutes` key design safely.
8. **Controlled cleanup.** Remove only code proven unused. Preserve legacy tables, old function source, queue rows, user data, media, migration records, and storage objects until dependencies and retention are documented.
9. **Fresh release verification.** Run the full test suite, backend integration in a disposable/staging environment, web export/browser smoke test, Android build/install/upgrade smoke test, and a regression matrix. Report any test that could not run as blocked, never as passed.

## 7. What this audit could not verify

This audit did not install packages, run TypeScript/ESLint/Vitest locally, launch an emulator, install the APK on a physical Android device, complete Google OAuth, create a disposable email account, upload media, send a push notification, or execute a real end-to-end post/DM/event journey. It also did not retrieve all deployed Edge Function source bodies; the connected source retrieval failed for several functions. Therefore, it is a source/backend metadata audit, not a certification that every screen and flow works.

The failed 17 November Nari UI acceptance test could be identified by workflow and step, but its detailed step log was not accessible in this inspection. The repair agent must retrieve/replicate that test and determine the underlying failure.

## 8. Release acceptance criteria

Hallyu is ready for a stabilization release only when:

- No unexplained migration or deployed-function drift remains, or every unresolved item is explicitly documented and blocks only the affected deployment path.
- A new account can register, complete verification where configured, get exactly one valid profile, complete onboarding, sign out, sign in again, and restore state after relaunch.
- The existing CEO role is preserved; ordinary accounts cannot acquire staff/CEO authority; role checks are enforced server-side.
- Feed, profile, posts/media, comments/replies, reactions, follows, saves, DMs, notifications, collections, watchlist/diary, search/catalog, and events return explicit errors instead of false empty/success states.
- Failed writes visibly fail and do not leave phantom posts, comments, messages, reactions, or uploads in the local cache.
- RLS and storage authorization tests pass for anonymous, member, moderator, admin, and CEO scenarios.
- No production data, user media, legacy audit history, migration history, or queue items were deleted as a cleanup shortcut.
- The existing full check suite passes, web export and browser smoke tests pass, and a Universal APK builds and installs/updates on Android.
- Every incomplete or externally blocked check is listed as a blocker with evidence.

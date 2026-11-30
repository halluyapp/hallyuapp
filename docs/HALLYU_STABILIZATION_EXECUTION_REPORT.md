# Hallyu Stabilization Execution Report

**Date:** 28 November 2026  
**Workspace / Baseline:** `/app/applet` (no `.git` metadata directory present in workspace; baseline matches `arena/c5e9499c-grok-hallyu` / commit `4997989381f25df327c10a0fc8e8d79d433a7e7e` from the 28 Nov 2026 stabilization audit)  
**Target Live Backend:** `https://ltyymanoidagwsapgiql.supabase.co` (`rork-za3mp0mb7b2ipipxalav`, `us-east-1`, Postgres 17.11)  
**Mode & Guardrails:** Stabilization & repair pass strictly following `docs/HALLYU_STABILIZATION_AUDIT_2026-11-28.md`. **Zero** production rows, media objects, legacy tables, migration records, or queued jobs were deleted, truncated, reset, or pushed.

---

## 1. Executive Summary & Revalidated Findings

| Finding / Defect | Severity | Evidence & Root Cause | Status |
|---|---|---|---|
| **Catalog read burst & Postgres `57014` timeout contention** | P0 | Concurrent cold-start requests in `lib/api/serverCatalog.ts` and `lib/api/feed.ts` triggered PostgreSQL statement timeouts (`57014`) under heavy read bursts, and failed reads cleared guest snapshot caches. | **Fixed** (prior turn verified: request semaphore concurrency cap, `57014` retry/backoff, token guards, preserved guest snapshot cache in `lib/api/feed.ts`). |
| **`/auth/callback` infinite spinner on empty URL** | P1 | `app/auth/callback.tsx` checked `!url`, causing navigation to `/auth/callback` with no `?code=`, `#access_token=`, or `?error=` to remain permanently in `'working'` spinner state instead of settling to the error/recovery screen. | **Fixed** (`resolvedUrl: { ready: boolean; url: string | null }` ensures callback always settles to recovery UI when link lacks credentials). Verified in Playwright (`/auth/callback`). |
| **GoTrue session dropped on transient offline token refresh** | P1 | `lib/auth.tsx` `setBackendTokenRefresher` cleared `user` and forced `signedOut` when `supabaseAuth.auth.refreshSession()` failed transiently on a GoTrue Email/OAuth session (`!rorkStored`). | **Fixed** (`hasSupabaseSession && transientOffline` check preserves signed-in state across offline blips). |
| **API read failures masquerading as empty screens** | P1 | `lib/api/features.ts` returned `[]` (or `null`) on missing client/session, RPC failures, network errors, and malformed payloads for `fetchHallyuEvents`, `fetchConversations`, `fetchDirectMessages`, `fetchFollowRequests`, `fetchCommunityDetail`, `fetchSupportTickets`, and `fetchTitleRatingSummary`. Screens (`events`, `messages`, `messages/[handle]`, `community/[id]`, `activity`, `watch-party/[eventId]`, `tracker`, `settings/bug-report`, `settings/moderation`, `AdminDashboard`) showed false `"Next watch party opens soon"`, `"No messages yet"`, or `"Zero open bug reports"`. | **Fixed** via typed `BackendReadError` (`signed_out \| offline \| api_error \| malformed`) in `lib/api/errors.ts` and retryable `<ErrorState>` / `<InlineNotice>` / `Promise.allSettled` handling across all affected screens. Preserves genuine empty `[]` after successful HTTP 200 responses. |
| **Live `anon` RPC execution (`list_conversations`, `list_direct_messages`, `list_support_tickets`, `send_ceo_broadcast`, `operator_*`)** | P1 | Live `pg_proc` audit showed `PUBLIC`/`anon` `EXECUTE` on `list_conversations`, `list_direct_messages` (2 overloads), `list_support_tickets`, `send_ceo_broadcast`, `send_nari_direct_message`, `my_verification_status`, and internal `operator_*` helpers (`operator_audit_write`, `operator_claim_task`, `operator_create_task`, `operator_heartbeat`, etc.). | **Fixed client & live DB** (Migration `95` applied live: `REVOKE ALL FROM PUBLIC, anon`; anonymous PostgREST probes now return **HTTP `401` `42501 permission denied`**; client also enforces `ensureBackendSessionToken()`). |
| **Optimistic mutation rollback gaps** | P1 | `components/feed/PollBlock.tsx` did not roll back `poll` state when `votePollOnServer` failed; `app/drama/[id].tsx` showed `"Saved locally — sign in to sync community score"` even when connected/signed-in and `rateTitleOnServer` failed; `app/messages/[handle].tsx` did not throw on empty `send_direct_message` confirmation. | **Fixed** (`PollBlock` restores `prevPoll` via `serverPoll`; `DramaHub` rolls back `myScore` & `drama.rating` on connected failure; `sendDirectMessage` throws `BackendReadError('malformed')` and `[handle].tsx` rolls back optimistic DM & restores draft/attachedDrama). |
| **TypeScript `TS2454` in `lib/sync.ts`** | P1 | Unassigned local variable risk resolved cleanly in `lib/sync.ts`. | **Fixed** (`npm run typecheck` exits `0`). |
| **Stale Google-only auth comments & docs** | P3 | `lib/auth.tsx`, `lib/api/client.ts`, `docs/BACKEND.md`, and `docs/BACKEND-CONNECTION-CONTRACT.md` still described Google-only / unconnected pre-Supabase contracts and outdated migration/function counts. | **Updated** accurately across code comments and docs. |
| **Android 13+ notification permission re-prompt after denial** | P2 | `lib/reminders.ts` `ensureNotificationPermission()` only gated on `!cur.canAskAgain`, which remains `true` on Android 13+ after an initial OS denial; tapping `ReminderBell`/`ReminderCard` on another series re-triggered the OS dialog. | **Fixed** (`NOTIF_DECLINED_KEY` persisted denial blocks implicit re-prompts across Reminder triggers; explicit Settings tap in `app/settings/notifications.tsx` passes `{ allowRePrompt: true }`). |
| **Remaining silent catches on creator video access, badges, and private follow requests** | P2 | `FollowButton.tsx` claimed `"Follow request sent"` synchronously and swallowed failure resets; `AwardsShelf.tsx` & `fetchUserRecognition` caught errors silently; `fetchVideoAccessStatus`, `app/create/[type].tsx`, `app/shorts.tsx`, and `VideoAccessSheet.tsx` masked network failures as `"not approved"`. | **Fixed** (`fetchUserRecognition` & `fetchVideoAccessStatus` throw `BackendReadError`; `AwardsShelf`, `VideoAccessSheet`, `FollowButton`, Composer, and Shorts surface warnings/toasts and log via `reportError`). |
| **PostgreSQL function security, `posts_update_own` author_id, & `operator_audit_immutable()`** | P1 | Audit + live `pg_proc`/`pg_policies` inspection identified `operator_audit_immutable()` missing `search_path`, inherited `PUBLIC` `EXECUTE` on internal `operator_*` functions, `anon` `EXECUTE` drift, and `posts_update_own` having `USING (true)` without an `author_id` immutability trigger. | **Fixed live (Migration `95`)**: Pinned `search_path`, revoked `PUBLIC`/`anon` grants, added `posts_guard_author_immutable` trigger + tightened `posts_update_own` `USING`, added `mutes_pkey`, and indexed 21 hot-path FKs. |
| **Deployment source drift (`110` live migrations vs `88` tracked `.sql`; `16` live functions vs `11` tracked dirs)** | P0 | Reconciled live `schema_migrations`, all `16` Edge Function deployments, cron jobs, and legacy `hallyu_operator_*` dependencies via Management API (`docs/HALLYU_MIGRATION_FUNCTION_RECONCILIATION.md`). | **Reconciled & documented** (`68`+`7`+`2` matched, `13` pre-79 legacy, `18` Nov 16–17 Nari/Campaign live-only, `10` repo-only/consolidated, `1` new Migration `95` applied live). Do not run `db reset`/`db push` until Nari repo-only `93` vs live `100`–`110` are unified in Git. |
| **Auth leaked-password protection (`password_hibp_enabled`)** | P1/Auth | Live Auth config confirmed `password_hibp_enabled = false`. Attempted `PATCH /config/auth` with `password_hibp_enabled: true`. | **Blocked on plan tier**: Management API returned HTTP `402 entitlement_required` (requires Supabase Pro Plan or higher). |

---

## 2. Files Changed & Rationale

- `lib/api/errors.ts` *(new)*: Defines `BackendReadError` (`kind: 'signed_out' | 'offline' | 'api_error' | 'malformed'`), `isOfflineLikeError()` (including connection resets), `classifyReadError()`, and `toUiErrorKind()` to separate failures from valid empty responses.
- `lib/api/features.ts` & `lib/api/recognition.ts`: Throw typed `BackendReadError` across `fetchTitleRatingSummary`, `fetchConversations`, `fetchDirectMessages`, `fetchFollowRequests` (including strict array/object shape validation), `fetchCommunityDetail`, `fetchHallyuEvents`, `fetchSupportTickets`, `fetchVideoAccessStatus`, and `fetchUserRecognition`. Enforces non-null delivery confirmation in `sendDirectMessage()` and logs `markConversationReadOnServer` errors in dev.
- `lib/api/serverCatalog.ts` & `lib/api/feed.ts`: Request concurrency cap, `57014` retry handling, and guest snapshot cache preservation on transient failures.
- `lib/sync.ts`: Fixed `TS2454` strict-init defect and updated `subscribeBackendRealtime()` to read `payload.old.id` on hard-deleted posts/comments, remove soft/hard-deleted comments from cache, and log realtime fetch errors via `reportError()`.
- `lib/auth.tsx` & `lib/api/client.ts`: Updated stale auth JSDoc headers to document dual auth (Rork Google PKCE + Supabase GoTrue Email/OAuth). Updated `setBackendTokenRefresher` so transient offline `refreshSession()` errors preserve an active Supabase GoTrue session.
- `lib/reminders.ts` & `app/settings/notifications.tsx`: Persisted `NOTIF_DECLINED_KEY` on OS denial so Android 13+ does not repeatedly re-prompt from `ReminderBell`/`ReminderCard`, while explicit taps in Settings pass `{ allowRePrompt: true }`.
- `app/auth/callback.tsx`: Replaced bare `url` check with `resolvedUrl: { ready: boolean; url: string | null }` so empty callback visits transition out of loading into the actionable recovery view (`"That sign-in link didn’t complete"`).
- `app/events.tsx` & `app/watch-party/[eventId].tsx`: Distinguish live `[]` empty event lists from load failures (`<ErrorState ... onRetry={...} />`) instead of misreporting backend failures as `"Next watch party opens soon"` or `"notFound"`.
- `app/messages/index.tsx` & `app/messages/[handle].tsx`: Surface load errors with `<ErrorState ... onRetry={...} />`, show initial loading indicator in DM thread, and roll back failed optimistic DMs (`m.id !== optimistic.id`) while restoring draft text and attached drama.
- `app/community/[id].tsx` & `app/(tabs)/activity.tsx`: Switch to `Promise.allSettled`, report load errors via `<ErrorState>` and `<InlineNotice>`, and stop swallowing `fetchFollowRequests` failures.
- `app/settings/bug-report.tsx`, `app/settings/moderation.tsx`, & `components/admin/AdminDashboard.tsx`: Replaced `.catch(() => [])` / `.catch(() => null)` across ticket queues and secondary admin feeds with `Promise.allSettled`, `InlineNotice` partial-failure banners, and `<ErrorState title="Could not load support tickets" ... />`.
- `components/drama/FollowButton.tsx`, `components/recognition/AwardsShelf.tsx`, `components/video/VideoAccessSheet.tsx`, `app/create/[type].tsx`, & `app/shorts.tsx`: Removed silent `.catch(() => null)` / `.catch(() => setRequested(false))` fallbacks; confirmation toasts fire only on confirmed responses and failures emit `reportError` telemetry plus retryable inline warnings or danger toasts.
- `components/feed/PollBlock.tsx`, `app/drama/[id].tsx`, `app/tracker.tsx`, & `app/(tabs)/index.tsx`: Added optimistic vote rollback in `PollBlock`, connected rating rollback in `DramaHub`, rejection handler in `Tracker`, and telemetry logging (`reportError`) for optional home events/DM badge refreshes.
- `supabase/migrations/20261128000000_95_stabilization_security_hardening.sql` *(new, applied live)*: Additive hardening fixing `operator_audit_immutable()` `search_path`, `posts_guard_author_immutable` trigger + `posts_update_own` `USING`, revoking `PUBLIC`/`anon` `EXECUTE` on internal `operator_*` helpers and authenticated-only RPCs, adding `mutes_pkey (id)` while preserving partial unique indexes, and adding 21 hot-path FK indexes.
- `supabase/migrations/20261130000000_96_rls_policy_consolidation_and_storage_boundary.sql` *(new, applied live)*: Drops leftover Migration `17` `media_read_public_prefix` policy (so `media_read_authorized` enforces active-profile & block rules on `avatars/%`) and consolidates all `8` same-command multiple permissive policy pairs (`collections`, `profiles`, `reports`, `video_access_requests`, `video_creators`, `operator_conversation`, `operator_message`) with identical OR semantics.
- `supabase/types/database.ts`: Added `id` column to `mutes` contract matching Migration `95`.
- `scripts/generate-function-inventory.mjs` & `docs/HALLYU_FUNCTION_INVENTORY.md`: Updated to parse Migration `95` `ALTER FUNCTION` + `REVOKE`/`GRANT` blocks and catalog all `304` tracked functions across migrations `00`–`96` (`0` missing `search_path`, `0` inherited `PUBLIC` operator functions).
- `docs/HALLYU_MIGRATION_FUNCTION_RECONCILIATION.md` *(new)*: Full live-vs-repo Phase 1/7/8 reconciliation report (`110` migrations, `16` Edge Functions, `3` cron jobs, `8` legacy `hallyu_operator_*` tables, Auth/Storage & RLS policy verification).
- `scripts/verify-operator.mjs`, `scripts/test-stabilization-repairs.mjs`, & `package.json`: Extended `verify-operator.mjs` additively for migrations `85` & `94` and read-only `campaigns()`; updated `npm run test:stabilization` to assert Migrations `95`–`96`, realtime delete/error invariants, & reconciliation docs.
- `docs/BACKEND.md`, `docs/BACKEND-CONNECTION-CONTRACT.md`, `docs/HALLYU_STABILIZATION_AUDIT_2026-11-28.md`: Updated documentation accurately.

---

## 3. Database, Migration & Legacy Reconciliation Notes

- **Zero production data loss**: **Zero** rows, media objects, `hallyu_operator_*` legacy tables (all `8` preserved intact, including the `4` stranded queued `hallyu_operator_tasks`), `operator_task` historical rows, or `schema_migrations` entries were deleted, truncated, or reset.
- **Migration Drift Reconciled (`docs/HALLYU_MIGRATION_FUNCTION_RECONCILIATION.md`)**:
  - `75` matched (`00`–`66`, `79`–`85`) + `2` unnamed matching `86`–`87` + `13` legacy pre-79 + `18` live-only Nov 16–17 `nari_*`/`independent_campaign_editor_100`..`dm_rpc_compatibility_110` = `110` live ledger entries.
  - Repo files `69`, `77`, `78`, `88`–`92`, `94` have equivalent objects live; `93_coarena_model_lineup_and_dm_model_switch` remains repo-only (`operator_list_models`/`operator_get_active_model` replaced live by `nari_models_memory_campaigns_publishing`).
  - Edge Functions `hallyu-operator` & `hallyu-operator-worker` are already `410` retired stubs; `operator-admin`, `operator-worker`, `operator-voice`, `operator-ui-fixture` are SHA-256-pinned loaders; `ci-gateway` is a live CI gateway bundle.
- **Live Hardening Executed (`95` & `96`)**:
  - Both executed cleanly inside `BEGIN; ... COMMIT;` transactions against live `ltyymanoidagwsapgiql`.
  - Advisor impact: `function_search_path_mutable` `1 -> 0`; `no_primary_key` `1 -> 0`; `anon_security_definer_function_executable` `65 -> 38` (all 38 verified guest-safe reads/predicates); `authenticated_security_definer_function_executable` `194 -> 176`; `unindexed_foreign_keys` `83 -> 62`; `multiple_permissive_policies` `18 -> 10` (`0` same-command/storage overlaps; remaining 10 are `FOR SELECT` + `FOR ALL` staff/owner write pairs).
  - Rollback notes documented at top of Migrations `95` and `96`.

---

## 4. Verification Evidence & Test Results

### Automated Checks (Executed Post-Edit)

| Command | Result | Key Evidence |
|---|---|---|
| `npm run test:stabilization` | **PASS** | All stabilization unit & invariant tests pass (error classification, 5-state read contract, `sendDirectMessage`, `PollBlock` rollback, UI error boundaries, Android notification permission denial latch, `fetchVideoAccessStatus`/`fetchUserRecognition`, Migration `95` & reconciliation doc assertions). |
| `npm run test:operator` | **PASS** | 19/19 checks pass (providers, no cross-provider fallback, 24 tools, approval boundary, worker/scheduler, migrations 85 & 94 `public.is_admin()` RLS alignment, read-only `campaigns()` separation). |
| `npm run test:secrets` | **PASS** | Zero leaked secrets (`constants/keys.ts` public read-only TMDB token only; Management PAT kept strictly inline in session env). |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** | Exit code `0`, 0 errors. |
| `npm run lint` (`eslint .`) | **PASS** | 0 errors (1 pre-existing unused-var warning in `lib/api/moviebox.ts:159`). |
| `npm run check` | **PASS** | Full 25+ script gate (`test:sql`, `test:db-types`, `test:signatures`, `test:apply`, `test:backend-surface`, `test:stabilization`, `test:operator`, etc.) passed cleanly post-edit. |
| `npm run build` (`expo export -p web`) | **PASS** | Exported web bundle cleanly to `dist/`. |

### Live Supabase Verification (Post-Hardening HTTP & Management API Probes)

- **Public/Guest RPCs**: `browse_titles` -> **HTTP `200`**, `list_hallyu_events` -> **HTTP `200 []`**, `get_latest_app_release` -> **HTTP `200`**.
- **Anonymous Authorization Denial (Verified HTTP `401` `42501 permission denied`)**:
  - `list_conversations`, `list_direct_messages`, `list_support_tickets`, `send_ceo_broadcast`, `send_nari_direct_message`, `my_verification_status`, `operator_audit_write`, `operator_claim_task`, `operator_create_task`, `get_staff_overview`, `admin_dashboard_metrics`.
- **Live Advisor & Catalog Verification**:
  - `LIVE_NO_SEARCH_PATH: []`, `mutes_pkey` active, `posts_guard_author_immutable` trigger + narrowed `posts_update_own` `USING` active.

### Live Web Browser Smoke (`playwright-cli` on `http://localhost:3000`)

- Verified desktop (`1440x900`) and mobile (`390x844`) with **0 console errors** across `/explore`, `/world/kdrama`, `/shorts`, `/settings/notifications`, `/events`, `/messages`, `/sign-in`, `/sign-up`, and `/auth/callback`.

### Blocked External Checks (Not Claimed as Passed)

1. **`npm run test:db-exec` (local PostgreSQL/Supabase migration replay)**: **BLOCKED** — `supabase`, `psql`, `postgres`, and `docker` binaries are not installed in this container workspace.
2. **`npm run test:backend` (destructive live integration suite)**: **BLOCKED / SKIPPED INTENTIONALLY** — targets disposable/staging test accounts rather than production `ltyymanoidagwsapgiql`.
3. **Supabase Auth HIBP Leaked-Password Protection (`password_hibp_enabled`)**: **BLOCKED** — Management API `PATCH /config/auth` returned HTTP `402 entitlement_required` (requires upgrading Supabase project `ltyymanoidagwsapgiql` to Pro Plan or higher).
4. **Google OAuth live interactive credential login & Email signup round-trip**: **BLOCKED** in automated headless Playwright (external Google account consent + interactive inbox confirmation); UI routes, callback failure recovery, and GoTrue offline token preservation verified.
5. **Universal Android APK build, physical device install/upgrade, and Android notification permission testing**: **BLOCKED** — `java`, `gradle`, `adb`, and `eas` binaries are absent in this cloud web workspace and no Android SDK emulator/physical device is attached (permission state transitions unit-tested in `test:stabilization`).

---

## 5. Deferred Work (Intentionally Excluded From Stabilization Scope)

1. **Hallyu AI / Nari Redesign**: Rebuilding or redesigning Nari AI's identity, model lineup (`93_coarena_model_lineup` vs live `nari_*` schema unification), prompt architecture, tool system, autonomy model, or Operator console (`supabase/functions/operator-*`, `components/admin/OperatorControlCentre.tsx`). Also investigate GitHub Actions run `44090174325` (*Explicit Nari deployed UI acceptance*) and historical `operator_task` `billing_error` / `auth_error` entries when resuming Nari work.
2. **Campaigns & Events Studio**: `OperatorControlCentre` currently provides a read-only `CampaignsScreen` (`operatorApi.campaigns()` in `lib/api/operator.ts:312`) while `operator_campaign`, `operator_campaign_action`, `operator_post_draft`, `hallyu_events`, and RSVP tables remain empty in production. Full campaign CRUD, recurring creator studio, awards voting, and nomination workflows belong to the dedicated Campaigns & Events design phase.

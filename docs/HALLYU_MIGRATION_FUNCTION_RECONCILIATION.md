# Hallyu Live Migration, Edge Function & Legacy Operator Reconciliation

**Reconciled:** 2026-11-28 (Live Supabase `ltyymanoidagwsapgiql`, Postgres 17.11, via Supabase Management API)  
**Scope:** Phase 1 (Migration & Function Drift), Phase 7 (Live Advisor/Privilege Verification), and Phase 8 (`hallyu_operator_*` Dependency Audit — Zero Data Loss).

---

## 1. Migration Ledger Reconciliation (`110` Live Ledger Entries vs `89` Repo Files)

Live `supabase_migrations.schema_migrations` contains **110** applied entries; the repository contains **89** SQL files (`00` .. `96`, with Migrations `95` and `96` authored and applied live cleanly). Note that Supabase CLI recorded deployment timestamps in `version` and stored the original `<timestamp>_<slug>` stem in `name` for `00`–`66`.

| Category | Count | Entries / Files | Live Status & Notes |
|---|---|---|---|
| **Matched (`00`–`66`, `79`–`85`)** | **75** (`68 + 7`) | `20260101120000_00_foundation` .. `20261111150000_66_login_engagement_catalog_and_release_repairs`, `20261115000000_79_operator_core` .. `20261115000006_85_operator_stabilisation` | Identical schema objects applied live (`00`–`66` stored under CLI-assigned `version` timestamps). |
| **Matched (Unnamed Live Entries matching `86`–`87`)** | **2** | `20261115000007` (`name = null`) & `20261115000008` (`name = null`) | Exact timestamp matches for repo `20261115000007_86_operator_knowledge.sql` and `20261115000008_87_operator_web_research.sql` (`operator_active_constitution`, `operator_knowledge_search` present live). |
| **Live-Only Pre-79 Legacy Operator (`67`–`68`, `hallyu_ai_*`, `hallyu_operator_*`)** | **13** | `67_hallyu_ai_operator`, `68_hallyu_ai_operations`, `hallyu_ai_runtime_vault_76`, `hallyu_ai_settings`, `restore_hallyu_ai_event_queues`, `repair_hallyu_ai_event_dispatch`, `hallyu_ai_apinex_only`, `hallyu_ai_event_claim_safety`, `remove_hallyu_ai_operator`, `hallyu_operator_foundation`, `hallyu_operator_member_dm`, `hallyu_operator_event_worker`, `hallyu_operator_public_mentions` | Historical Nov 12–13 operator iterations. `hallyu_ai_*` objects were dropped by `remove_hallyu_ai_operator`; `hallyu_operator_*` tables retain live rows (Section 4) and had capture triggers dropped later by `nari_phase1_core_stabilisation_v2`. |
| **Live-Only Nov 16–17 Nari & Campaign Migrations** | **18** | `nari_phase1_core_stabilisation_v2`, `nari_models_memory_campaigns_publishing`, `operator_voice_limits`, `operator_intelligence`, `operator_knowledge_legacy_isolation`, `operator_targeted_claim`, `operator_research_provenance`, `independent_campaign_editor_100`, `single_use_action_approvals_101`, `approval_execution_lease_102`, `campaign_announcements_103`, `campaign_ballots_and_notifications_104`, `atomic_approved_tools_105`, `operator_control_status_106`, `retire_unimplemented_registry_aliases_107`, `tool_contract_alignment_108`, `atomic_publish_timestamps_109`, `dm_rpc_compatibility_110` | Applied directly on Nov 16–17. Introduced `operator_model`, `operator_voice_request`, `operator_campaign_action`, `operator_knowledge_revision`, `operator_acceptance_run`, `operator_get_dm_workspace_state()`, `operator_set_conversation_preferences(...)`, `operator_campaign_*`, and 3-arg `list_direct_messages(text, integer, timestamptz)`. Also caused `anon` grant drift on `list_conversations`, `list_direct_messages`, `list_support_tickets`, `operator_heartbeat(5 args)`, etc. (remediated by Migration `95`). |
| **Live-Only Unknown / Empty `bytes=0`** | **0** *(aside from 2 unnamed `86`/`87` above)* | All `31` named live-only entries have full `statements` SQL in `supabase_migrations.schema_migrations`. | All DDL statements audited (`vaultRef` entries contain `vault.decrypted_secrets` references only — no plaintext secret values copied). |
| **Repo-Only / Consolidated Objects (`69`, `77`, `78`, `88`–`94`)** | **10** | `69_app_release_notifications`, `77_preserve_general_fixes`, `78_drop_hallyu_ai_operator`, `88_operator_conversation_fix` .. `92_operator_heartbeat_counters`, `93_coarena_model_lineup_and_dm_model_switch`, `94_operator_rls_and_integrity_repairs` | Verified live object-by-object: `69` (`notify_all_members`, `handle_app_release_published`), `77` (`complete_onboarding`), `88` (`operator_capture_member_dm`), `92` (`operator_heartbeat(5 args)`), and `94` (`operator_constitution`/`operator_knowledge` `is_admin()` policies) are **present live** (consolidated via `nari_*` or applied out-of-ledger). **Only `93`** (`operator_list_models`, `operator_get_active_model`) is absent live because live uses `nari_models_memory_campaigns_publishing` (`operator_get_dm_workspace_state`, `operator_set_conversation_preferences`). |
| **New Stabilization Hardening (`95`–`96`)** | **2** | `20261128000000_95_stabilization_security_hardening.sql`, `20261130000000_96_rls_policy_consolidation_and_storage_boundary.sql` | Authored and **applied live** in transactions (`BEGIN; ... COMMIT;`) without modifying `schema_migrations` or deleting rows. Idempotent locally and live (`95` fixes grants/`search_path`/`mutes_pkey`/`posts` author guard/FK indexes; `96` drops leftover `media_read_public_prefix` & consolidates all 8 same-command permissive RLS policy pairs). |

**Recommendation on `supabase db push`**: Continue withholding blanket `supabase db push` / `db reset` until Nari/Campaigns phase reconciles `88`–`94` vs the Nov 16–17 `nari_*` migrations (`100`–`110`) into Git. All stabilization SQL changes were applied directly via idempotent transactions `95` and `96`.

---

## 2. Deployed Edge Functions Reconciliation (`16` Active Functions)

All `16` functions report `status: ACTIVE` and `verify_jwt: false` (each enforces caller JWT / service-role / OIDC verification inside its handler).

| Slug | Live Ver | Entry / Deployment Mechanism | Repo Tracking Status | Notes & Integrity |
|---|---|---|---|---|
| `operator-admin` | `v11` | `operator-admin.js` (loader -> GitHub raw commit `653d4039...`) | Tracked dir (`supabase/functions/operator-admin/index.ts` + `_bundles/operator-admin.js`) | Deployed loader `611b` (`sha256:a353e564bcd2`) pins older Git bundle (`98d72b4e...`); repo `_bundles/operator-admin.js` is newer (`sha256:d7d464579412...`, `22211b`). Enforces admin/CEO profile check. |
| `operator-worker` | `v24` | `operator-worker.js` (loader -> GitHub raw commit `cbef61f3...`) | Tracked dir (`supabase/functions/operator-worker/index.ts` + `_bundles/operator-worker.js`) | Deployed loader `668b` (`sha256:b32e33472040`) pins Git bundle (`2c489b65...`); repo `_bundles/operator-worker.js` is newer (`sha256:6bfc8fde2e84...`, `67911b`). Verifies `operator_verify_worker`. |
| `operator-voice` | `v12` | GitHub raw loader (`ref=653d4039...`, `667b`, `sha256:2cfa7b097b27`) | **Live-only / untracked** | Loads `supabase/functions/_bundles/operator-voice.js` pinned to SHA-256 `f1e36ffd9364...`. |
| `operator-ui-fixture` | `v9` | GitHub raw loader (`ref=ba5ee10e...`, `728b`, `sha256:8b9d079ed1bb`) | **Live-only / untracked** (QA/CI fixture) | Loads `supabase/functions/_bundles/operator-ui-fixture.js` pinned to SHA-256 `578e5cec5af6...`. |
| `hallyu-operator` | `v11` | Inline stub (`281b`, `sha256:5daa3ca73104`) | **Retired legacy stub** | Returns HTTP `410` (`{ "error": "retired_legacy_function", "canonical": "operator-admin" }`). Safe to leave as `410` tombstone. |
| `hallyu-operator-worker` | `v12` | Inline stub (`261b`, `sha256:49a4104cd268`) | **Retired legacy stub** | Returns HTTP `410` (`{ "error": "retired_legacy_function", "canonical": "operator-worker" }`). Safe to leave as `410` tombstone. |
| `ci-gateway` | `v29` | ESZIP (`ci-gateway/index.ts`, `463,201b`, `sha256:e9e22df36e10`) | **Live-only / untracked** | CI automation gateway bundling `_shared/cors.ts` and `ci-gateway/index.ts`. |
| `auth-broker` | `v24` | Inline bundle (`1,485b`, `sha256:ae856010603c`) | Tracked (`supabase/functions/auth-broker/index.ts`) | Proxies `/initiate`, `/token`, `/refresh` to `https://api.rork.com/oauth/*`. |
| `release-maintenance` | `v24` | Inline bundle (`7,923b`, `sha256:5b018e99b03b`) | Tracked (`supabase/functions/release-maintenance/index.ts`) | Verifies GitHub Actions OIDC RS256 JWKS token for APK release maintenance. |
| `catalog-jobs` | `v27` | `catalog-jobs/index.ts` | Tracked (`supabase/functions/catalog-jobs/index.ts`) | Requires `service_role`; invokes `run_scheduled_jobs()`. |
| `catalog-sync` | `v27` | `catalog-sync/index.ts` | Tracked (`supabase/functions/catalog-sync/index.ts`) | Requires `service_role`; ingests TMDB via RPCs. |
| `media-cleanup` | `v27` | `media-cleanup/index.ts` | Tracked (`supabase/functions/media-cleanup/index.ts`) | Requires `service_role`; drains `media_removal_queue`. |
| `moderation-digest` | `v27` | `moderation-digest/index.ts` | Tracked (`supabase/functions/moderation-digest/index.ts`) | Requires `service_role`; summarizes moderation backlog. |
| `moviebox` | `v27` | `moviebox/index.ts` | Tracked (`supabase/functions/moviebox/index.ts`) | Watch stream proxy function. |
| `purge-deleted-accounts` | `v27` | `purge-deleted-accounts/index.ts` | Tracked (`supabase/functions/purge-deleted-accounts/index.ts`) | Requires `service_role`; purges expired deleted profiles & drains media. |
| `push-dispatch` | `v27` | `push-dispatch/index.ts` | Tracked (`supabase/functions/push-dispatch/index.ts`) | Requires `service_role`; claims `notification_deliveries` and dispatches pushes. |

---

## 3. Cron Jobs & Scheduler Separation

| `jobid` | `jobname` | Schedule | Command | Target Queue / System | Last Live Run |
|---|---|---|---|---|---|
| `1` | `hallyu-operator-tick` | `* * * * *` | `select public.operator_scheduler_tick();` | `operator_schedule` -> `operator_task` / `operator_worker` | Succeeded |
| `2` | `operator-memory-retention` | `17 3 * * *` | `select public.operator_memory_expire();` | `operator_memory` retention | Succeeded |
| `3` | `hallyu-campaign-announcements` | `* * * * *` | `select public.operator_campaign_action_sweep(); select public.operator_campaign_ballot_tick();` | `operator_campaign` / `operator_campaign_action` | Succeeded |

- **Events vs Campaigns**: `hallyu_events` + `hallyu_event_rsvps` (`app/events.tsx`) remain strictly separate from `operator_campaign` / `operator_campaign_action` / ballot ticks (both empty live; Campaign UI stays read-only).

---

## 4. Phase 8 Legacy `hallyu_operator_*` Dependency Map (Preserved Zero Data Loss)

All `8` legacy tables have **RLS enabled with default-deny client policies** (`0` client access) and were left **completely intact**:

| Table | Live Rows | Active Dependencies & Notes |
|---|---|---|
| `hallyu_operator_audit` | `38` | Append-only historical audit log. Referenced only by legacy `hallyu_operator_*` SQL functions. |
| `hallyu_operator_config` | `1` | Legacy config row. No active `operator_*` code reads it. |
| `hallyu_operator_conversations` | `5` | Historical conversations before Nov 15 migration to `operator_conversation`. |
| `hallyu_operator_events` | `36` | Historical inbound events before Nov 15 switch. |
| `hallyu_operator_provider_usage` | `37` | Historical provider call logs. |
| `hallyu_operator_public_reply_map` | `0` | Empty legacy mention map; `hallyu_operator_capture_public_mention` trigger already dropped on `public.comments`. |
| `hallyu_operator_reply_map` | `27` | Legacy DM reply map; `hallyu_operator_capture_ai_dm` trigger already dropped on `public.direct_messages`. |
| `hallyu_operator_tasks` | `38` | `33` completed (31 clean + 2 provider errors), `1` failed (`public_context_unavailable` Nov 14), **`4` queued** (`1` `public_interaction` Nov 14, `3` `member_message` Nov 15 — left stranded when `hallyu-operator-worker` retired to HTTP `410`). Still has `hallyu_operator_dispatch_task` trigger bound to itself. |

- **Remaining Cross-References in Active Functions**:
  - `operator_verify_worker`, `operator_dispatch_task`, and `operator_redispatch_queued` check `vault.decrypted_secrets WHERE name IN ('operator_worker_token', 'hallyu_operator_worker_token')` as a harmless Vault secret name fallback (does not touch `hallyu_operator_*` tables).
  - Eight legacy functions (`hallyu_operator_send_ai_reply`, `hallyu_operator_claim_task`, `hallyu_operator_verify_worker_token`, `hallyu_operator_dispatch_task`, `hallyu_operator_capture_ai_dm`, `hallyu_operator_member_context`, `hallyu_operator_capture_public_mention`, `hallyu_operator_send_public_reply`) remain dormant in `public`.
- **Safe Archival Path (Deferred to Future Maintenance)**: Export `hallyu_operator_*` JSON/CSV snapshots to cold backup storage first, rotate Vault to `operator_worker_token` only, drop legacy trigger `hallyu_operator_dispatch_task` + 8 `hallyu_operator_*` functions, and archive/drop the 8 tables only after owner sign-off.

---

## 5. Auth & Storage Configuration Verified Live

- **Storage & RLS Policy Triage (Post-Migration 96)**:
  - `app-releases`: `public = true`, `100 MB` limit, APK/octet-stream/JSON only; policies `app_releases_public_read` (`SELECT`), `app_releases_service_write` (`service_role` only).
  - `media`: `public = false`, `100 MB` limit, strict image/video/audio MIME allowlist; owner-scoped folder writes (`storage_owner(name) = current_profile_id()`), `media_read_own`, and `media_read_authorized` (`catalog/%`, active non-blocked `profiles.avatar_path`, and visible `post_media`). Migration `96` dropped leftover Migration `17` `media_read_public_prefix` so `avatars/%` always enforces block/active checks.
  - Same-action multiple permissive policy overlaps (`collections`, `profiles`, `reports`, `video_access_requests`, `video_creators`, `operator_conversation`, `operator_message`, and `storage.objects`) were consolidated with identical OR logic via Migration `96` (`pg_policies` same-command overlaps: **`0`**). The `10` remaining Supabase performance lints are intentional `FOR SELECT` read policies alongside `FOR ALL` staff/owner write policies (`app_releases`, `badge_definitions`, `communities`, `hallyu_event_rsvps`, `hallyu_events`, `recognition_config`, `user_awards`, `operator_constitution`, `operator_knowledge`, `operator_model`) kept intact to preserve admin/Nari policy ownership.
- **Auth Config (`/config/auth`)**:
  - `external_email_enabled = true`, `mailer_autoconfirm = true`, `password_min_length = 6`, `disable_signup = false`, `external_anonymous_users_enabled = false`.
  - `external_google_enabled = true` (`external_google_client_id = null`; Google OAuth runs via `auth-broker` / Rork PKCE `https://api.rork.com/oauth/*`).
  - `password_hibp_enabled = false`: Attempted `PATCH /config/auth` with `{"password_hibp_enabled": true}` -> **HTTP `402` (`entitlement_required`: `"Configuring leaked password protection via HaveIBeenPwned.org is available on Pro Plans and up."`)**. Requires project billing upgrade to Supabase Pro before HIBP leaked-password checks can be enabled.

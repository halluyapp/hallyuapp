# Hallyu — Product Audit (session 2026-12-13)

Branch `arena/c5e9499c-grok-hallyu`, base `8985a5ba3`. Live backend: Supabase project `ltyymanoidagwsapgiql`.
Status words: **VERIFIED** = proven by a test or live query this session; **FIXED-UNVERIFIED-ON-DEVICE** = code/DB fix in place, not yet exercised on a phone; **BLOCKED** = needs something outside the repo; **OPEN** = not done.

## Stack (verified)
- Expo SDK ~51 / React Native / Expo Router; web build hosted on Vercel; Android APK via EAS/GitHub.
- Supabase: Postgres (126 applied migrations at start of session), Auth, Storage, Realtime, Edge Functions (`operator-worker` v43, `operator-voice` v31, `operator-admin` v27, `catalog-sync`, plus two retired `hallyu-operator*` functions still deployed).
- Nari (AI operator) runs as queued `operator_task` rows processed by `operator-worker` (heartbeat seen 2026-12-13 02:23 UTC).

## Area summary
| Area | State | Notes |
|---|---|---|
| Nari replies to tags/comments | **BLOCKED** | Tags are captured (4 `reply_public_mention` tasks queued), but every AI provider is down: Gemini & Coarena `unavailable`, Rork `billing_error`. 411 tasks dead-lettered `no_usable_provider` in 7 days. Fix = working provider (Lovable AI bridge, deferred by owner) or restore a provider key. |
| Nari tag detection | VERIFIED | `@Nari`, `(@nari)`, `@hallyu.ai.` match; `me@nari.com`, `@narikim`, `@nari_fan` don't (migration 109 live). |
| Deleted posts re-appearing | FIXED (earlier session) | Store prune + active-ID reconciliation; posts absent server-side. |
| Google sign-in | FIXED-UNVERIFIED-ON-DEVICE | App prefers Supabase OAuth. Still needs Google client IDs + redirect URLs configured in Supabase Auth dashboard. |
| Notifications delete / full view | FIXED-UNVERIFIED-ON-DEVICE | Migration 107 live. |
| DM images | FIXED-UNVERIFIED-ON-DEVICE | Migration 108 live. |
| Save post as image / video | FIXED-UNVERIFIED-ON-DEVICE | Image + branded video export present. Audio-only posts do not exist in the data model (`Post` has images/video only), so no audio export defect; audio posts would be a new feature. |
| Catalogue worlds/taxonomy | VERIFIED | Mislabelled titles (e.g. Japanese live action tagged as anime, foreign titles tagged Hollywood) are now re-filed instead of leaking into wrong rails. |
| Security (DB functions) | VERIFIED | P0 impersonation hole closed (see issue register H-001). |
| Premium redesign (fonts, feed layout) | OPEN | Pretendard already in theme; full visual pass not started. |
| Cinematic tour, Studio, onboarding | OPEN (not audited this session) | Added by other contributors 2026-12-11/12. |
| Android release / Play Store | OPEN | Deferred by owner. |

## What "done" still requires
1. A working AI provider for Nari (single biggest user-visible failure).
2. On-device QA pass of the FIXED-UNVERIFIED items (see QA matrix).
3. Supabase Auth: Google provider configured; leaked-password protection turned on.
4. Premium redesign pass.

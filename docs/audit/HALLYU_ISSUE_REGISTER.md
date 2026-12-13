# Hallyu — Issue Register

| ID | Pri | Area | Issue | Evidence | Status |
|---|---|---|---|---|---|
| H-001 | P0 | Security | `operator_clear_dm_history` and `operator_delete_nari_thread` trusted a caller-supplied `p_actor`. Anyone — even signed-out, both functions were granted to `anon` — could pass an admin's profile id and wipe another member's DMs or Nari chats. A caller with no profile also slipped past the role check (`NULL not in (...)` is NULL). | Function source, `has_function_privilege` | **FIXED + VERIFIED** (migration 116; anon has no execute; authenticated spoof returns `forbidden` in a rolled-back test) |
| H-002 | P1 | Security | `operator_record_undo`, `tag_title_tropes`, `catalog_normalize_stale_airing` executable by PUBLIC (anon could write undo-log rows or force catalogue-wide updates). | Supabase security advisor | **FIXED + VERIFIED** (service-role only; cron jobs run as owner, unaffected) |
| H-003 | P0 | Nari | No usable AI provider → Nari can't reply to tags, comments, DMs, research or publish. | `operator_provider` health, 411 dead-lettered tasks / 7 days | **BLOCKED** (owner deferred Lovable AI bridge) |
| H-004 | P1 | Nari | Reply sweeps show "completed" every few minutes while sending 0 replies, which hides the outage in dashboards. | 1,433 completed sweeps, all "0 replies" | **FIXED** — Nari admin Overview shows a red "Nari can't reply right now" banner listing each provider's state when none is usable (typecheck + test:operator pass; not yet seen against live data) |
| H-005 | P1 | Catalogue | Mislabelled world/format leaked titles into wrong rails. | `test:audit` | **FIXED + VERIFIED** |
| H-006 | P2 | Tooling | Backend-surface check flagged `$fn$`-quoted SQL functions as empty stubs (false alarm). | `test:backend-surface` | **FIXED + VERIFIED** |
| H-007 | P2 | Tooling | Generated DB types missing `tropes` table / `titles.tropes`. | `test:db-types` | **FIXED + VERIFIED** |
| H-008 | P1 | Auth | Leaked-password protection disabled in Supabase Auth. | Security advisor | OPEN — dashboard toggle (Auth → Policies) |
| H-009 | P1 | Auth | Google sign-in needs Supabase Google provider config. | Earlier session | OPEN — dashboard config |
| H-010 | P2 | Ops | Retired Edge Functions `hallyu-operator` and `hallyu-operator-worker` still deployed and ACTIVE. | `list_edge_functions` | **RETIRED** — both bodies replaced with a 410 Gone stub (JWT still required). The slugs still exist; delete them in Supabase → Edge Functions if wanted |
| H-011 | P3 | Security | 9 tables with RLS on and no policies (old `hallyu_operator_*`, analytics partitions) — deny-all, safe, but legacy clutter. | Advisor | **ARCHIVED** — migration 117 moved the 8 `hallyu_operator_*` tables and their 9 functions into private schema `legacy_archive` (no API access). Nothing dropped; reversible. Analytics partitions are intentional |
| H-012 | P2 | Security | 48 SECURITY DEFINER functions callable by anon; reviewed list — remaining ones are public read RPCs (feed, search, catalogue) or self-checking (`record_event`, `submit_support_ticket`). | Advisor + manual review | REVIEWED |
| H-013 | P2 | Product | Premium redesign (feed layout, typography, buttons). | Owner request | **PARTIAL** — welcome hero rebuilt for phones (one primary action, calmer copy, readable contrast, seasonal-colour-safe badges); feed Follow made quiet; duplicate like count removed. Other screens not redesigned |
| H-014 | P2 | Onboarding | A failure while setting up push on the last onboarding step could leave someone stuck there. | Code review | **FIXED** — push setup wrapped; onboarding always completes |
| H-015 | P3 | Feed | "Community Shorts" card on the guest feed shows "0s" and an empty thumbnail. | Web screenshot, 393px | OPEN |
| H-016 | P3 | Review | Studio (save/filters/export), tour (timer + audio cleanup) reviewed — no defects found. | Code review | REVIEWED |

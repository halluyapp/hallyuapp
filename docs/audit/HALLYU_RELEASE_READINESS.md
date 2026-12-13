# Hallyu — Release Readiness

**Verdict: not ready for public launch.** Code checks pass and the critical security hole is closed, but Nari — the headline feature — can't reply at all until an AI provider works.

## Must fix before launch
1. Nari AI provider (H-003).
2. Google sign-in configured and tested on device (H-009).
3. Leaked-password protection on (H-008).
4. QA matrix rows 1–10 passed on Android and web.

## Should fix
- Show provider outages in the admin panel instead of "completed" sweeps (H-004).
- Remove retired Edge Functions and legacy `hallyu_operator_*` tables (H-010, H-011) — needs owner approval.
- Premium redesign pass (H-013).

## Later
Play Store listing, SEO for the web build, launch marketing.

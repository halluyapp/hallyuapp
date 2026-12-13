# Hallyu — QA Test Matrix

Automated = run this session in CI-style scripts. Device = must be checked on Android + web (Vercel).

| # | Flow | Automated | Device result |
|---|---|---|---|
| 1 | Sign up / sign in with email | auth-repairs ✅ | ☐ |
| 2 | Google sign-in (new + returning user appears in Supabase Auth) | — | ☐ (needs provider config) |
| 3 | Deleted posts stay gone after re-login and cache clear | stabilization ✅ | ☐ |
| 4 | Feed loads, follow button on posts, follow/unfollow persists | engagement-feed ✅ | ☐ |
| 5 | Save post as image (light/dark) downloads to gallery / browser | — | ☐ |
| 6 | Save video post as branded video with audio | — | ☐ |
| 7 | Notifications: open detail, delete one, delete group, delete all | — | ☐ |
| 8 | DM: send image, receive image, open fullscreen; non-participant can't read | sql ✅ (policy) | ☐ |
| 9 | Tag @Nari under a post / reply to Nari comment → Nari replies in thread | operator ✅ (pipeline) | ☐ **blocked by provider** |
| 10 | Nari DM chat; delete own Nari chat | — | ☐ |
| 11 | Non-admin cannot clear others' DMs or delete others' Nari chats | live SQL ✅ | n/a |
| 12 | Explore worlds: no anime in K-drama rails, no foreign titles in Hollywood | audit ✅ | ☐ |
| 13 | Search titles / people / communities | — | ☐ |
| 14 | Realtime: new comment/DM appears without refresh | realtime ✅ | ☐ |
| 15 | Admin dashboard: support/reports, Nari control | — | ☐ |
| 16 | Cinematic tour on low-end phone | — | ☐ |

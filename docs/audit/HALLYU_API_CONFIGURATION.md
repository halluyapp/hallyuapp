# Hallyu — API & Provider Configuration

No secret values are stored in this file.

| Service | Used for | Where configured | State (2026-12-13) |
|---|---|---|---|
| Supabase | DB, auth, storage, realtime, edge functions | `EXPO_PUBLIC_SUPABASE_URL` / anon key in app env; service role in Edge Function secrets | Healthy |
| Gemini (`gemini-3.5-flash-lite`) | Nari default model | `operator_provider` row + Edge secret | **unavailable** since 2026-12-07 |
| Coarena (`gpt-6-luna`) | Nari fallback | `operator_provider` | **unavailable** since 2026-12-09 |
| Rork (`claude-haiku-4.5`) | Nari backup; optional Google auth | `operator_provider`, `EXPO_PUBLIC_GOOGLE_AUTH_PROVIDER=rork` | **disabled — billing error** |
| Lovable AI bridge | Planned primary for Nari | Project "Nari AI Bridge" (unpublished) | Deferred by owner |
| Google OAuth | Sign-in | Supabase Auth → Providers → Google (client ID/secret, redirect URLs incl. app scheme and Vercel domain) | Needs owner configuration |
| TMDB / catalogue sync | Titles, posters | `catalog-sync` Edge Function secrets | Running (cron) |
| Vercel | Web hosting | Vercel project | Active |
| GitHub Actions / EAS | Android builds | Repo workflows | Not exercised this session |

## Restoring Nari quickly
Any one of: top up Rork billing and set `enabled=true`; supply a valid Gemini key; or publish the Lovable AI bridge and register it as an OpenAI-compatible provider in `operator_provider`. Dead-lettered mention tasks can then be re-queued.

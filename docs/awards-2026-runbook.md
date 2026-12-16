# Hallyu Awards 2026 — event runbook

## Season
| Stage | When (WAT) | What fans see |
| --- | --- | --- |
| Fan voting | now → Fri 25 Dec, 21:00 | Event home with countdown, 20 awards in 4 tiers, ballot progress |
| Countdown | 25 Dec 21:00 → Sun 27 Dec, 20:00 | Voting closed, ceremony countdown, sealed running order |
| Live ceremony | Sun 27 Dec, 20:00 | `/awards/ceremony` reveals winners one by one (refreshes every 6 s) |
| Hall of Fame | after the show | Ceremony page becomes the results page; winners on every award |

## Voting rules (server-enforced in `award_cast_vote`)
- Signed-in members only; one vote per award per day (Africa/Lagos day), until the award closes.
- Everyone sees **who is leading** (`award_leaders`, name only).
- Percentages (`award_category_standings`) unlock only after you have voted in that award; admins always see them.

## Running the show (Admin → Awards dashboard → **Ceremony**)
1. Voting closes on its own at the deadline. "Close voting now" (tap twice) closes everything early.
2. **Go live** — the ceremony screen switches to live mode for everyone.
3. **Reveal winner** — opens the next envelope in running order (Trailer first, Drama of the Year last).
   The winner and two runners-up are computed from the votes and published; ties break by nominee order and are noted.
4. **End the live show** when the last envelope is open.

## Database
- 118 `awards_event` — event fields, 20 merged categories, daily votes, leaders/turnout, ceremony RPCs.
- 119 `awards_nominee_polish` — nominee photos, fan-facing subtitles, K/C badges, duplicate clean-up (data was applied live; safe to re-run).
- 120 `awards_public_read` — signed-out visitors can read the awards (fixes "permission denied for function is_admin").

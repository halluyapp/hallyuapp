# Hallyu Studio & Product Roadmap

This document tracks the core product upgrades shipped in this milestone and the architecture for **Hallyu Cut** (Phase 2).

---

## Phase 1 — Shipped Today

### 1. Live Backend & Full-Power `@Nari`
- Applied live Supabase migrations (`106`–`110`) directly to production (`ltyymanoidagwsapgiql`) and deployed the updated `operator-worker` and `catalog-sync` Edge Functions.
- `@Nari` replies reliably to direct post mentions (including on its own community threads) with strict `@nari` word-boundary matching, respects post deletions cleanly on re-login, supports Activity delete-all + full-body preview, and enables full DM photo sharing with live upload progress and fullscreen download.

### 2. Full-Text Save-as-Image Snapshots
- Removed the 14-line truncation cap on `PostSnapshotSheet` so long reviews, episode breakdowns, and community posts export **100% of their text** cleanly at 2x–3x resolution across **Obsidian**, **Cinema**, and **Paper** themes.

### 3. Accurate, Self-Updating Explore & TMDB Catalog
- Fixed stale `status = 'airing'` flags so completed or legacy catalog series (such as 1990s–2006 shows) never masquerade as **Airing Now** or hijack **Top 10 This Week**.
- Added dynamic calendar-year rails (**2026 Releases** and **2025 Favorites**) that automatically stay aligned with the current year.
- Scheduled automated daily `catalog-sync` refresh via `pg_cron` so airing status, trending charts, and new releases update themselves.

### 4. Bold, Sleek Typography & Decluttered Feed
- Upgraded post body weight (`Pretendard-Medium`), bold headline contrast, and inline `**bold**` formatting so everyday posts read with editorial punch.
- Cleaned trailing `#hashtag` clutter out of main post prose, presenting at most 3 quiet topic tags beneath the post instead of bright inline spam.
- Consolidated stacked top-of-feed banners so member posts lead immediately above the fold.

### 5. Interactive In-App Motion Tour (`/tour`)
- Built a choreographed, playable 5-scene product walkthrough directly inside Hallyu—demonstrating sign-in, bold feed + Save-as-Image, live Explore + spoiler shields, `@Nari` replies + DM photos, and Hallyu Studio + OST soundtracks.
- Accessible from the Welcome screen and replayable anytime via `/tour`.

### 6. Hallyu Studio v1 (Photo Studio + OST Song Library)
- **Photo Studio (`PhotoStudioModal`)**:
  - Cinematic mood presets: `Original`, `K-Drama Warm`, `Seoul Noir`, `Pastel Romance`, `Vintage Film`, and `Cinema 16:9`.
  - Iconic **K-Drama Yellow Subtitle**, Editorial Serif, and Bold Impact text overlays with Top / Center / Bottom positioning.
  - Translucent **Drama / Episode / Rating** corner stamp toggle.
  - Aspect ratio presets (`Original`, `1:1`, `4:5`, `9:16`, `16:9`) with real baked PNG export straight into the post composer.
- **OST & Sound Library (`OstPickerSheet` & `SoundtrackPill`)**:
  - Real-time OST search powered by the Apple iTunes Search API (official 30-second AAC previews & album artwork) plus curated K-Drama / C-Drama / Anime OST starters.
  - Auto-suggests matching OSTs whenever you tag a drama in the composer.
  - Interactive feed audio pill with play/pause, live progress bar, and one-tap **"Use sound"** remixing.

---

## Phase 2 — Hallyu Cut & Nari AI Edit Assist (Next)

### 1. Hallyu Cut (CapCut-Style Multi-Clip Video Studio)
- **Timeline Editor**: Multi-clip trim, split, reorder, and drag-to-scrub playhead for 9:16 fan edits and episode reaction reels.
- **Audio & Beat Sync**: Attach OST previews or uploaded clips to a waveform track with visual beat markers and fade-in / fade-out envelopes.
- **Timed K-Drama Subtitles**: Keyframed yellow subtitles synced to clip timestamps with bilingual Korean/English dual-line templates.
- **Transitions & Speed Ramps**: Smooth cross-dissolve, flash cut, slow-mo (0.5x) emotional zoom, and 1.5x–2x montage pacing.
- **Export Pipeline**: Client-side WebCodecs / FFmpeg WASM render on web and native AVFoundation / Media3 export on mobile, uploading finished MP4 edits directly into Hallyu Shorts & Feed.

### 2. Nari AI Edit Assist
- **Auto-Caption & Hook Generator**: Draft punchy spoiler-safe titles, episode recaps, and subtitle lines from a tagged drama + episode number.
- **OST Matcher**: Recommend the exact iconic OST track matching a scene's mood (heartbreak, confession, cliffhanger, triumph).
- **One-Tap Beat Cut Templates**: Pick 3–6 stills or short clips and let Nari assemble a pre-timed K-Drama tribute reel ready for final tweaks in Hallyu Cut.

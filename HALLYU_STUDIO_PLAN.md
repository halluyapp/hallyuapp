# Hallyu Studio & Product Roadmap

This document tracks everything already shipped in Phase 1 and the complete roadmap for what remains across **Full Music Library**, **Hallyu Cut**, **Nari AI Edit Assist**, and **Mobile Native Upgrades**.

---

## Phase 1 — Shipped & Live

### 1. Live Backend & Full-Power `@Nari`
- Applied live Supabase migrations (`106`–`110`) to production (`ltyymanoidagwsapgiql`) and deployed updated `operator-worker` and `catalog-sync` Edge Functions.
- `@Nari` replies reliably to direct post mentions (including on its own community threads) with strict `@nari` word-boundary matching, respects post deletions cleanly on re-login, supports Activity delete-all + full-body preview, and enables full DM photo sharing with live upload progress and fullscreen download.

### 2. Full-Text Save-as-Image & X-Style Branded Video Save
- **Full-Text Image Snapshots**: Removed the 14-line truncation cap on `PostSnapshotSheet` so long reviews, episode breakdowns, and community posts export **100% of their text** cleanly at 2x–3x resolution across **Obsidian**, **Cinema**, and **Paper** themes.
- **Branded Video Card Export (X-Style)**: Video posts and Shorts now default to **Save post as video** inside the exact same Hallyu branded card format (live looping preview, theme picker, full un-truncated post text, OST/drama tags, Hallyu watermark, and preserved original audio), exporting as a playable `.mp4`/`.webm` video on Web and saving directly to the device library on native, while keeping a **Still image** toggle if desired.

### 3. Accurate, Self-Updating Explore & TMDB Catalog
- Fixed stale `status = 'airing'` flags so completed or legacy catalog series (such as 1990s–2006 shows) never masquerade as **Airing Now** or hijack **Top 10 This Week**.
- Added dynamic calendar-year rails (**New in 2026** and **Best of 2025**) that stay aligned with the current year automatically.
- Upgraded `discover_catalog` for seamless guest & member browsing and scheduled a daily `pg_cron` catalog accuracy sweep (`hallyu-catalog-accuracy-sweep`).

### 4. Bold, Sleek Typography & Decluttered Feed
- Upgraded post body weight (`Pretendard-Medium`), bold headline contrast, and inline `**bold**` formatting so everyday posts read with editorial punch.
- Cleaned trailing `#hashtag` clutter out of main post prose, presenting at most 3 quiet topic tags beneath the post instead of bright inline spam.
- Consolidated stacked top-of-feed banners so member posts lead immediately above the fold.

### 5. Interactive In-App Motion Tour (`/tour`)
- Built a choreographed, playable 5-scene product walkthrough directly inside Hallyu—demonstrating sign-in, bold feed + Save-as-Image/Video, live Explore + spoiler shields, `@Nari` replies + DM photos, and Hallyu Studio + OST soundtracks.

### 6. Hallyu Studio v1 (Photo Studio + OST Starter Library)
- **Photo Studio (`PhotoStudioModal`)**: 6 cinematic mood presets, K-Drama Yellow Subtitle / Editorial / Bold Impact overlays, Drama/Episode corner stamp, aspect ratio presets, and baked PNG export.
- **OST Starter Library (`OstPickerSheet` & `SoundtrackPill`)**: Live iTunes OST search (30s previews + artwork), drama-aware suggestions, in-feed player, and one-tap **"Use sound"** remixing.

---

## Remaining Roadmap — What Is Left to Build

### 1. Full Music & Sound Library (Normal Songs + Full-Length Tracks Beyond 30s)
Move beyond 30-second OST previews into a complete, multi-genre music & sound ecosystem:
- **All Genres, Not Just OSTs**: Browse and search K-Pop, Pop, Afrobeats, R&B, Hip-Hop, Indie, Lo-Fi, Instrumental, and Viral Sounds alongside K-Drama / C-Drama / Anime OSTs.
- **Full-Length Track Playback & Custom Trim Window** (No 30s Ceiling):
  - **Tier A — Free Open & Royalty-Free Full-Track APIs (Immediate)**: Integrate **Audius** (full-length independent & mainstream-adjacent tracks across all genres with free streaming URLs), **Jamendo**, and curated royalty-free music catalogs so creators can attach full 2–5 minute songs and scrub/pick any start–end window with a visual waveform trimmer.
  - **Tier B — Original Sound Uploads & Video Audio Extraction (Immediate)**: Let members upload `.mp3`/`.m4a`/`.wav` tracks or **"Extract sound from video"** directly into Supabase Storage, creating dedicated **Sound Pages** (`/sound/[id]`) where anyone can tap **"Use this sound"** (just like TikTok / Reels).
  - **Tier C — Licensed Commercial Music Catalog (Growth Stage)**: Integrate a commercial music licensing provider (e.g., Feed.fm / 7digital / Universal & Sony label APIs) once Hallyu scales revenue so full chart-topping songs are legally cleared for full-length edits.
- **Smart Audio Controls**: Volume mixer (Original Video Audio vs. Background Song), fade-in / fade-out, loop toggle, and saved **Favorites / My Sounds** tab inside the Sound Picker.

### 2. Hallyu Cut (CapCut-Style Multi-Clip Video Editor)
- **Multi-Clip Timeline**: Import multiple videos/photos, trim, split, reorder, and drag-to-scrub playhead for 9:16 fan edits, scene breakdowns, and reaction reels.
- **Audio & Beat Sync**: Layer full songs from the Full Music Library onto an audio lane with waveform rendering and snap-to-beat cut markers.
- **Timed K-Drama Subtitles & Captions**: Keyframed yellow subtitles synced to timestamps with bilingual Korean/English dual-line presets and entrance animations.
- **Effects, Transitions & Speed Ramps**: Cross-dissolve, flash cut, slow-mo (`0.5x`), montage speedup (`1.5x`–`2x`), cinematic LUT filters, and Ken Burns photo-to-video motion.
- **Export Pipeline**: Client-side WebCodecs / FFmpeg WASM render on web and native AVFoundation (iOS) / Media3 Transformer (Android) export for crisp MP4 uploads directly to Hallyu Feed & Shorts.

### 3. Native Mobile Branded Video Card Compositing (iOS & Android)
- Today, Web exports a full composited branded video card (`.mp4`/`.webm`) with card frame + text + audio, while native iOS/Android saves the clean video file directly to the camera roll.
- **Remaining**: Add a native AVFoundation / Media3 or server-side Edge/FFmpeg video card compositor so iOS & Android builds also burn the Obsidian/Cinema/Paper card header, full post copy, and Hallyu watermark directly into the saved MP4.

### 4. Nari AI Edit Assist & Autonomous Creator Tools
- **Auto-Caption & Hook Generator**: Draft spoiler-safe headlines, episode recaps, and timed subtitle lines from a tagged drama + episode number.
- **Smart Song & OST Matcher**: Suggest the ideal song or OST matching a scene's mood (heartbreak, confession, hype, cliffhanger).
- **One-Tap Beat-Cut Templates**: Pick 3–6 stills or short clips and let Nari assemble a beat-synced tribute reel ready for fine-tuning in Hallyu Cut.
- **Remaining Nari Operations Polish**: Live scheduled posting verification on custom cadence, richer thread-wide context awareness when replying deep in comment chains, and member-facing `/nari` prompt presets.

### 5. Launch, Polish & Growth Readiness
- **True Push Notifications** (Expo Push + APNs/FCM) for `@Nari` replies, DMs, mentions, and airing episode alerts.
- **Watch Party / Live Episode Rooms**: Synchronized episode countdown & live spoiler-gated chat rooms when major K-Dramas drop weekly episodes.
- **Public Shareable Web Previews (OG Cards)** for `/p/[id]` and `/tour` so links shared on X, WhatsApp, and Instagram render rich poster/post previews that funnel new fans into the app.

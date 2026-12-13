# Hallyu Cut — Creation Studio Plan

_Status: approved for build (2026-12-11). Scope confirmed with product: camera + gallery input, full pro
editor, real publishing to the feed, Create-tab entry, mobile + web parity._

## 1. The migration in one paragraph

Today's creation path is a composer with a video attachment: `CreateSheet` → `/create/[type]` →
`ImagePicker.launchImageLibraryAsync({ allowsEditing: true })` — the OS trim sheet is the entire "video
editor", one clip at a time, no overlays, no audio, no filters. Hallyu Cut replaces that step with a
first-class **creation studio**: capture or import clips, cut them on a real timeline, layer text,
stickers, filters, transitions, music and voiceover with keyframe control, then export a finished
vertical video and publish it through the existing, already-real video pipeline. Video editing becomes a
permanent product capability, not a picker option.

## 2. What already exists (ground truth — reuse, don't rebuild)

| Layer | Existing piece | Reuse in studio |
| --- | --- | --- |
| Entry | Tab-bar Create → `CreateSheet` (6 types) → `/create/[type]`; long-press → `/create/post` | Tab Create opens the Studio hub; classic types become secondary doors inside it; long-press keeps the classic composer |
| Short composer | `app/create/[type].tsx` (1362 lines): picker, duration gates, access gate, publish stages | Publish stages, `VideoAccessSheet`, duration `LIMITS` reused verbatim |
| Publish pipeline | `runAtomicPostPublishPipeline` → `uploadAsset` (→ `begin_media_upload` RPC → `media` bucket) → `attachAsset` → `verifyPostMedia`, poster via `uploadPoster`/`makePoster` | **Unchanged.** The studio's export output is just another `videoInput.url` |
| Gates | `video_creators` allowlist + monthly byte budget + `video_access_requests` (migration 39); `fetchVideoAccessStatus` + `VideoAccessSheet` client | Checked before export/publish exactly as the short composer does today |
| Playback | `components/media/FeedVideo.tsx`, `app/shorts.tsx`, signed URLs (`refreshSignedUrl`) | Unchanged — exported mp4 flows through the same path |
| Storage | Private `media` bucket: 100 MB ceiling, mimes `video/mp4` + `video/quicktime` (+ images) | Export targets mp4 under 100 MB; `LIMITS.shortVideo` 60 s / `postVideo` 140 s |
| Capture libs | `expo-camera` 15, `expo-image-picker` 15, `expo-media-library` 16, `expo-video-thumbnails` 8, `expo-av` 14 | All present — no new deps for capture |
| Studio precedents | `PhotoStudioModal`, `OstPickerSheet`, drafts store, `haptic`, `useReduceMotion` | Patterns + components reused |
| Stack | Expo SDK 51, RN 0.74.5, RN-web 0.19, prebuild workflow (`expo run:android/ios`) | Native modules are possible; web is a first-class target |

**No database changes are required.** Posts, `post_media`, storage policies, and the video gates already
support everything the studio publishes. The only optional backend touch is §7.3 (webm mime), and only
if a browser cannot record mp4.

## 3. Architecture

```
app/studio/_layout.tsx        stack for the studio
app/studio/index.tsx          hub — New Cut (hero), classic post doors, drafts, access chip
app/studio/capture.tsx        camera capture (record clips) + gallery import (multi-clip)
app/studio/edit.tsx           the editor: preview + timeline + tool trays
lib/studio/project.ts         ★ StudioProject model — deterministic timeline math (pure, unit-tested)
lib/studio/drafts.ts          persist/load projects as drafts (existing drafts store, local only)
lib/studio/export/engine.ts   ExportEngine interface + orchestration (progress, cancel, limits)
lib/studio/export/webEngine.ts     web: WebGL/canvas compositor → MediaRecorder
lib/studio/export/ffmpegGraph.ts   native: timeline JSON → ffmpeg filter_complex transpiler (pure)
lib/studio/export/nativeEngine.ts  native: runs the graph, returns mp4 URI
components/studio/*           TimelineTrack, ClipTile, TransportBar, ToolTray, OverlayInspector,
                              FilterStrip, AudioTrackRow, KeyframeRuler, PublishReview, …
```

### 3.1 One project model, two renderers, two exporters

`StudioProject` is the single source of truth — JSON-serializable, pure functions compute duration,
clip ranges, and overlay visibility windows:

```ts
interface StudioProject {
  v: 1;
  canvas: { width: 1080; height: 1920 };        // 9:16 master
  clips: Clip[];                                 // ordered main track
  overlays: Overlay[];                           // text / sticker, keyframed transforms
  filters: Grade;                                // per-clip or global color grade
  transitions: Transition[];                     // between clip i and i+1
  audio: { tracks: AudioTrack[] };               // music + voiceover, volume envelopes
  caption?: { text: string };                    // post copy lives in the composer step
}
interface Clip { id; sourceUri; inMs; outMs; speed; /* 0.25–4× */ grade?: Grade }
interface Overlay { id; kind: 'text' | 'sticker'; startMs; endMs;
  transform: Keyframed<'x' | 'y' | 'scale' | 'rotation' | 'opacity'>; text? | sticker?; style? }
```

- **Preview (web)**: one WebGL canvas composites videos + overlays each rAF — the *same* code path the
  export engine drives, so what you see is byte-for-byte what exports.
- **Preview (native)**: stacked `expo-av` players (only adjacent clips mounted) + native overlay views;
  filters preview as tint/matrix approximations; export applies the full grade. Documented divergence,
  converged later by moving native preview onto `expo-gl`.
- **Export (web)**: canvas frames → `canvas.captureStream(30)` + Web Audio mixdown
  (`MediaStreamAudioDestination`) → `MediaRecorder` (`video/mp4;codecs=avc1…` where supported).
  Real-time speed, zero new dependencies.
- **Export (native)**: `ffmpegGraph.ts` transpiles the project into a `filter_complex` graph
  (concat + trim + setpts for speed, `overlay`/`enable` for keyframed stickers, `colorkey` for chroma,
  `amix` for audio) executed by the native engine (§7.1). Offline render, no real-time constraint.

### 3.2 ExportEngine interface

```ts
interface ExportEngine {
  id: 'web' | 'native';
  supports(project: StudioProject): SupportReport;   // feature-by-feature, with reasons
  export(project, opts: { onProgress; signal }): Promise<ExportResult>; // { uri, mime, durationMs, bytes }
}
```

Orchestration enforces the existing product limits before a byte moves: duration ≤ 60 s (short) /
140 s (post clip), output ≤ 100 MB (bitrate ladder: 720p ≈ 3 Mbps, 1080p ≈ 5 Mbps), mime ∈ bucket list,
and `video_creators` access via the existing status check.

## 4. Editor feature map (what "full pro" means here)

| Capability | Model | Web preview/export | Native preview | Native export |
| --- | --- | --- | --- | --- |
| Multi-clip timeline, trim/split/reorder | ✅ v1 | ✅ | ✅ | ✅ ffmpeg concat/trim |
| Speed ramp 0.25–4× | ✅ v1 | ✅ | ✅ (approx.) | ✅ setpts/atempo |
| Text + stickers, per-property keyframes | ✅ v1 (keyframe arrays from day one) | ✅ | ✅ | ✅ overlay expressions |
| Filters / color grade | ✅ v1 (`Grade` params) | ✅ WebGL (exact) | ⚠ tint approx | ✅ full grade |
| Transitions (fade, slide, zoom, flash) | ✅ v1 | ✅ | ✅ | ✅ xfade |
| Music + voiceover, volume envelopes, fades | ✅ v1 | ✅ Web Audio mix | ✅ players + recorder | ✅ amix/adelay |
| Frame-by-frame scrub (thumbnail ruler) | ✅ v1 | ✅ seek-capture | ✅ `expo-video-thumbnails` | n/a |
| Layers (z-order, groups) | ✅ v1 schema (`z`) | ✅ | ✅ | ✅ chain order |
| Chroma key | ✅ v1 | ✅ shader | ✅ preview approx | ✅ `chromakey` |
| Curve editor, masks, effects (blur/glitch) | v2 schema slot | later | later | later |

Hallyu flavor shipped with v1: drama-style subtitle style presets, OST music door (reuses
`OstPickerSheet` catalog), fandom sticker pack, Hallyu watermark toggle (reuses poster mark).

## 5. UX flow

1. **Create tab** → `/studio` hub: hero **New Cut** → source sheet (Record / Gallery) ; classic six
   post types as secondary doors (opens existing `CreateSheet` grid); drafts (classic + studio).
2. **Capture** (`/studio/capture`): `expo-camera` viewfinder, record segments (multiple takes = multiple
   clips), or gallery multi-select; trim each import to in/out before it enters the timeline; web uses
   `getUserMedia` + file input.
3. **Edit** (`/studio/edit`): vertical preview stage over a draggable timeline (main track + audio row +
   overlay row), tool tray: Text, Stickers, Filters, Transitions, Speed, Audio, Keyframes. Transport:
   play/pause, scrub, split-at-playhead, delete, reorder.
4. **Next → Publish review**: poster pick (from `makePoster`), caption, drama tag, spoiler, access gate
   (`VideoAccessSheet` if needed) → **Export** (progress, cancelable) → existing publish stages UI
   (`upload → create → attach → verify`) → lands on the post, plays in feed/shorts.

## 6. Milestones (each independently shippable)

| # | Deliverable | Proof |
| --- | --- | --- |
| M1 | Studio hub + routing + Create-tab entry + drafts plumbing | typecheck/lint; hub renders; classic doors still open composer |
| M2 | Capture: camera record + gallery multi-import (web parity) | clips land in a project; limits enforced |
| M3 | Timeline editor v1: preview player, trim/split/reorder/speed, text/stickers, filters, transitions | editor round-trips a project JSON |
| M4 | Audio: music tracks + voiceover recording + envelopes | mixed in preview |
| M5 | **Web export engine** → real mp4/webm file from a project | file plays; matches preview |
| M6 | Publish integration: export → existing pipeline → post in feed | end-to-end post with video |
| M7 | Native export engine (transpiler + runner) + native camera polish | same project exports on device |
| M8 | Pro pass: keyframe editor UI, chroma key, frame ruler, layers manager | feature matrix complete |

## 7. Decisions & risks

### 7.1 Native export engine
**Chosen: timeline → ffmpeg graph transpiler behind `ExportEngine`, with a custom
AVAssetWriter/MediaCodec module as the documented fallback.**
ffmpeg-kit was retired upstream (Feb 2025) but its prebuilt LGPL packages (incl. openh264 → H.264/AAC
mp4) still install and compile under prebuild. Accepted risks: +25–35 MB app size, no upstream fixes,
Expo-SDK compatibility to verify at first native build. If the build fails or size is unacceptable, the
fallback is a purpose-written encoder module (~2 platforms) — the transpiler and everything above it
stay identical either way. Web never depends on this: MediaRecorder is its own engine.

### 7.2 Preview/export parity
Web: exact (shared canvas path). Native: grade approximated in preview, exact at export; documented in
the editor's filter tray. Convergence (expo-gl preview) is a later milestone, not a blocker.

### 7.3 Browser mime coverage
`MediaRecorder` mp4: Chrome/Edge ≥ 130, Safari ✓; Firefox records webm. Plan: feature-detect
`video/mp4;codecs=avc1` first. If unavailable → single additive migration appending `video/webm` to the
`media` bucket's `allowed_mime_types` (array append only; passes `test:sql`/localdb checks). No other
backend change.

### 7.4 Budgets & egress (unchanged policy)
Export ladder keeps a 60 s short ≈ ≤ 25 MB — inside the composer's 100 MB cap and well inside the
default 1 GiB/month `video_creators` budget. The studio surfaces remaining budget in the publish review
(same status call as today).

### 7.5 Standing constraints honored
Expo/React Native only (canvas via `react-native-web`/DOM on web, views on native — no second
framework); no Supabase auth changes; no new tables/functions; no DB changes except the optional
§7.3 mime append; classic composer and all six post types remain; existing gates, drafts, playback,
and moderation untouched.

## 8. Test plan

- **Unit (node --test)**: `project.ts` timeline math (clip ranges, speed, keyframe windows, duration),
  `ffmpegGraph.ts` snapshot tests (project → graph strings), export limit enforcement.
- **Render smoke (jsdom + react-test-renderer, pattern from `scripts/test-tour-smoke.mjs`)**: studio hub,
  editor shells, publish review render + unmount with no leaked rAF.
- **Manual matrix**: web Chrome/Safari record+export; Android/iOS capture+export; feed playback of an
  exported file; access-gated user sees `VideoAccessSheet`; reduced-motion respected.
- Existing `npm run check` suite must stay green.

## 9. Non-goals (v1)

Live streaming, duets/stitches, AI generation, AR masks, collaborative editing, server-side rendering,
desktop-native apps, and any change to how drama catalog/watch surfaces work.

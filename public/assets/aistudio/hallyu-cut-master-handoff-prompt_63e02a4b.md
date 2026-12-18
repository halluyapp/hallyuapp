# HALLYU CUT — MASTER REBUILD & IMPLEMENTATION HANDOFF

## PROJECT MISSION

You are taking over the development of Hallyu Cut, a premium, CapCut-level video editing studio integrated into the Hallyu ecosystem.

This is an existing project undergoing a major architectural and product reconstruction.

Your responsibility is to inspect the actual codebase, understand the existing implementation, preserve working functionality, and execute the complete rebuild.

This is NOT a proposal exercise.

The requirements below have already been discussed and approved. Do not restart product discovery, unnecessarily question settled decisions, or replace the requested product with a simplified editor.

Your assignment is to IMPLEMENT, TEST, REPAIR AND VERIFY.

---

## PART 1 — EXISTING TECHNICAL BASELINE

The previously inspected codebase had:

- Expo SDK 51 (`expo: ~51.0.28`).
- EAS configuration in `eas.json`.
- `developmentClient: true` configured.
- A unified timeline/project architecture.
- Existing editing components and operations.
- React Native WebView-based editing/export functionality.
- Web and mobile editing implementations.

Previously identified missing dependencies:

- `expo-dev-client`
- `@shopify/react-native-skia`
- A proper native video export implementation.

These are historical findings. Verify the current repository before making changes.

### Expo strategy

Initially preserve Expo SDK 51.

Install compatible versions of the necessary native packages.

Only upgrade to Expo SDK 52 or later if a verified technical dependency requires it.

Do not upgrade Expo simply because a newer version exists.

Establish working EAS development builds for Android and iOS.

Maintain Web compatibility throughout the reconstruction.

---

## PART 2 — CORE ARCHITECTURE

### 2.1 Unified StudioEngine

Create a unified StudioEngine interface.

Web, Android and iOS must use the same StudioProject data structure and editing operations.

The project must open consistently across platforms.

Core files and architecture to inspect and preserve where appropriate:

- `project.ts`
- `operations.ts`
- `keyframes.ts`
- `edit.tsx`
- `CompositionStage`
- `CutTimeline`

The StudioProject must support:

- Video clips.
- Image clips.
- Audio tracks.
- Text and subtitles.
- Effects.
- Transitions.
- Masks.
- Keyframes.
- Speed adjustments.
- Filters and color grading.
- Overlay layers.
- Export settings.

Maintain reliable undo/redo history and autosave.

### 2.2 Native GPU Preview

Remove dependence on WebView Canvas 2D as the primary mobile editing engine.

Use React Native Skia for GPU-based rendering and visual composition.

Native video decoding:

- iOS: AVFoundation / AVPlayer.
- Android: MediaCodec and compatible native video surfaces.
- Web: HTML video and WebCodecs where supported.

Use Skia for:

- Text rendering.
- Filters.
- Visual effects.
- Masks.
- Transitions.
- Blend modes.
- Overlay composition.
- Interactive editing controls.

Maintain a consistent visual result across platforms.

### 2.3 UI-thread interaction

Use Reanimated SharedValues for:

- Playhead movement.
- Timeline scrubbing.
- Timeline zooming.
- Clip trimming.
- Canvas dragging.
- Pinch gestures.
- Overlay positioning.

Avoid unnecessary React renders during continuous gestures.

Commit undo snapshots after completed interactions rather than every movement.

### 2.4 Hardware-accelerated export

Implement native export modules.

**Android:**

- AndroidX Media3 Transformer.
- Hardware encoding.
- OpenGL-based effect pipeline where appropriate.
- H.264 and HEVC support where available.

**iOS:**

- AVAssetExportSession.
- AVVideoComposition.
- Metal-based compositing where necessary.

**Web:**

- WebCodecs.
- MP4 muxing.
- OfflineAudioContext.
- MediaRecorder only as a compatibility fallback.

Export must preserve:

- Video duration.
- Audio duration and synchronization.
- Frame rate.
- Resolution.
- Effects.
- Transitions.
- Text.
- Keyframes.
- Multiple audio tracks.

Do not report successful export until the resulting media has been verified.

---

## PART 3 — COMPLETE CAPCUT-LEVEL FEATURE REQUIREMENTS

### 3.1 Core editing

Implement:

- Split.
- Trim in/out.
- Ripple delete.
- Slip and slide.
- Duplicate.
- Replace media.
- Freeze frame.
- Reverse.
- Crop.
- Rotate.
- Mirror.
- Fit, fill, contain and cover.
- Aspect ratios: 9:16, 1:1, 4:5, 16:9 and 2.35:1.
- Blur backgrounds.
- Solid backgrounds.
- Gradient backgrounds.
- Custom photo backgrounds.
- Smart reframing and subject centering.

### 3.2 Speed and keyframes

- Speed range 0.1x–10x.
- Preserve pitch.
- Smooth speed ramp editor.
- Bezier velocity curves.
- Montage, Hero, Bullet, Jump Cut and Flash presets.
- Position keyframes.
- Scale keyframes.
- Rotation keyframes.
- Opacity keyframes.
- Filter intensity keyframes.
- Blur keyframes.
- Audio volume keyframes.
- Linear, Ease In, Ease Out, Smooth and Snap easing.
- Motion path visualization.

### 3.3 Color grading

Provide at least 25 cinematic filters.

Include:

- Intensity slider.
- Exposure.
- Brightness.
- Contrast.
- Saturation.
- Temperature.
- Tint.
- Highlights.
- Shadows.
- Whites.
- Blacks.
- Sharpen.
- Vignette.
- Grain.
- Fade.
- HSL channel adjustments.
- Copy grade.
- Apply grade to all clips.
- Original-versus-edited comparison.

Include K-drama, C-drama, anime and cinematic film-inspired presets.

### 3.4 Effects and compositing

Implement at least 80 effects across the supported effect categories.

Examples:

- Glitch.
- VHS.
- Chromatic aberration.
- Film burn.
- Halation.
- Glow.
- Blur.
- Rack focus.
- Camera shake.
- Beat zoom.
- Light leaks.
- Sparkle.
- CRT.
- Rain.
- Snow.

Implement at least 46 transitions.

Examples:

- Cross dissolve.
- Whip pan.
- Zoom blur.
- Glitch cut.
- Flash white.
- Flash black.
- Light wipe.
- Slide.
- Spin.
- Film roll.

Additional compositing:

- Multiple picture-in-picture layers.
- Video and photo overlays.
- Blend modes.
- Green screen.
- Blue screen.
- Interactive eyedropper.
- Chroma tolerance.
- Edge feathering.
- Spill suppression.
- Linear masks.
- Circle masks.
- Rectangle masks.
- Heart masks.
- Star masks.
- Mirror masks.
- Invert and feather controls.

All visual effects must work in preview and export.

Do not implement decorative controls that do nothing.

### 3.5 Text and subtitles

Implement:

- Direct-on-video text editing.
- Drama subtitle presets.
- Karaoke gradients.
- Neon text.
- Editorial text.
- Bold impact text.
- Custom fonts.
- Gradient fills.
- Stroke.
- Shadow.
- Background boxes.
- Letter spacing.
- Line height.
- Curved text.
- Text entrance animations.
- Text exit animations.
- Loop animations.
- Adjustable animation duration.
- Automatic speech-to-text captions.
- Word-level timestamps.
- Karaoke highlighting.
- Batch caption styling.
- Subtitle script editor.
- SRT import and export.

### 3.6 Hallyu templates and Nari integration

Create:

- Hallyu editing templates.
- Drama-specific edit templates.
- Anime templates.
- Character introduction templates.
- Couple edits.
- Fight-scene edits.
- Cinematic transitions.
- OST synchronization templates.
- Reusable user-created templates.

Users should be able to replace footage while retaining the template's editing structure.

Nari must eventually generate these projects automatically.

### 3.7 Full audio studio

This section requires particular attention.

Implement:

- Multiple audio tracks.
- Music tracks.
- Voiceover recording.
- Sound effects.
- Real audio waveforms.
- Beat detection.
- Beat markers.
- Manual beat marking.
- Beat synchronization.
- Audio extraction.
- Volume up to 200%.
- Fade in/out.
- Volume keyframes.
- Automatic ducking.
- Audio speed.
- Pitch adjustment.
- Voice effects.
- Noise reduction.
- Voice isolation.

#### FULL-LENGTH MUSIC REQUIREMENT

The current music implementation has two serious problems:

1. Some downloaded audio exports only approximately 17 seconds even when the selected preview is 30 seconds.
2. The available music is restricted to approximately 30-second previews.

Both problems must be addressed.

Hallyu Cut must support complete songs, not just preview clips.

Required behaviour:

- Retrieve complete tracks from an authorized full-length music source.
- Support tracks longer than 30 seconds.
- Support songs lasting several minutes.
- Allow users to select and import full songs.
- Preserve the actual source duration.
- Allow trimming to any desired section.
- Allow looping when a song is shorter than the video.
- Allow fading and volume automation.
- Allow multiple audio tracks.
- Synchronize music to video and effects.
- Export the complete selected audio region.
- Support long edits without arbitrary 17-second or 30-second limitations.

Investigate the current API and determine whether it returns preview URLs, complete media URLs, or expiring URLs.

Do not mistake a preview endpoint for a full-track endpoint.

If a different music API is required, identify legitimate providers and their licensing restrictions before integration.

Do not hardcode temporary media URLs.

#### AUDIO EXPORT BUG INVESTIGATION

Trace the entire audio pipeline:

Source selection → download/import → decoding → timeline duration → trimming → audio mixing → muxing → final export.

Determine exactly why a 30-second selection can produce a 17-second file.

Test:

- 17-second audio.
- 30-second audio.
- 60-second audio.
- 3-minute audio.
- 5-minute audio.
- Audio longer than the video.
- Audio shorter than the video.
- Multiple overlapping tracks.

Verify the resulting file duration using media metadata and actual playback.

---

## PART 4 — COMPLETE STUDIO UI/UX REBUILD

The current modal-heavy workflow must be replaced.

The target is a professional CapCut-style editing environment.

### 4.1 Permanent video stage

The preview stage should occupy approximately 48% of the available workspace.

It must remain visible when editing:

- Filters.
- Adjustments.
- Speed.
- Masks.
- Chroma key.
- Text.
- Effects.
- Transitions.

Support:

- Pinch-to-zoom.
- Canvas panning.
- Fit reset.
- Direct overlay selection.
- Direct text editing.
- Accurate selection bounds.
- Live alignment guides.
- Social-media safe zones.
- Original-versus-edited comparison.

### 4.2 Transport controls

Implement:

- Play/pause.
- Accurate timecode.
- Frame stepping.
- Previous/next frame.
- Unified audio mixer.
- Clear audio controls.
- Undo/redo.
- Action labels.

Web keyboard shortcuts:

- Space: Play/pause.
- J/K/L: Playback shuttle.
- S or Cmd/Ctrl+B: Split.
- Delete: Ripple delete.
- Cmd/Ctrl+Z: Undo.
- Mouse wheel: Timeline zoom.

### 4.3 Multi-track timeline

Create dedicated tracks for:

- Main video.
- Overlay/PiP.
- Text/captions.
- Effects.
- Audio.

Every track should have:

- Mute.
- Hide.
- Lock.

Implement:

- Smooth zoom.
- Pinch zoom.
- Adaptive timeline ruler.
- Drag-and-drop clip ordering.
- Thumbnail-based reorder mode.
- Trim magnifier.
- Clear transition handles.
- Persistent filmstrip cache.
- Real audio waveforms.

### 4.4 Docked parameter trays

Remove obstructive editing modals.

Tools should open parameter trays in the lower workspace while the video remains visible.

The interface should feel like a professional editing application, not a collection of unrelated settings screens.

Maintain responsive layouts for phones, tablets and desktop Web.

---

## PART 5 — CAPTURE, PROJECTS AND EXPORT

### Capture

Implement:

- Front/rear camera.
- Countdown.
- Capture speed.
- Grid.
- Flash.
- Live filters.
- Multi-clip capture.
- Media pool.
- Broken URI recovery.

### Project management

Implement:

- Automatic saving.
- Crash recovery.
- Project drafts.
- Duplicate project.
- Rename.
- Delete.
- Persistent project storage.
- Reliable media relinking.

### Export

Provide:

- 720p.
- 1080p.
- 30fps.
- 60fps.
- Configurable bitrate.
- Estimated file size.
- Cover selection.
- Cover text.
- Real progress.
- Estimated remaining time.
- Cancellation.
- Camera Roll export.
- Downloads export.
- Hallyu Feed publishing.
- Hallyu Shorts publishing.

Publishing must use the existing Hallyu backend and authentication system.

Do not create an unrelated publishing backend.

---

## PART 6 — NARI AI OPERATOR RECONSTRUCTION

This is a new dedicated phase.

Nari must become an intelligent video-editing operator inside Hallyu Cut.

Nari is not merely a chatbot that gives users editing suggestions.

Nari must understand the project, create editing decisions, execute supported editing operations and return an editable StudioProject.

### 6.1 Remove obsolete AI configurations

Inspect the existing Nari implementation.

Identify:

- Dead AI configurations.
- Obsolete model providers.
- Broken API integrations.
- Duplicate AI services.
- Unused model definitions.
- Stale endpoints.
- Broken tool registrations.
- Invalid fallbacks.
- Outdated prompts.
- Old editing logic.

Remove obsolete configurations only after identifying their dependencies.

Do not delete working Hallyu AI Operator capabilities that are unrelated to video editing.

Rebuild the model configuration cleanly.

### 6.2 Model architecture

Create a provider-independent model routing system.

Potential model responsibilities:

**GPT-6**

- Main orchestration.
- Tool selection.
- Editing workflow management.
- General reasoning.

**Gemini Pro**

- Footage understanding.
- Scene analysis.
- Visual descriptions.
- Creative edit planning.
- Video understanding where supported by the actual API.

**Claude**

- Complex creative instructions.
- Code generation.
- Structured editing plans.
- Difficult reasoning.

**Gemini Flash**

- Lightweight analysis.
- Fast supporting tasks.

These are proposed roles, not permission to invent unavailable model IDs.

Inspect the actual provider APIs, available models, authentication methods, quotas and capabilities.

Use existing valid API credentials where possible.

Do not pretend to have configured an API key that was never supplied.

Do not assume Google AI Studio offers free access to every model.

If a new API key is genuinely necessary, identify the exact provider and explain what capability requires it.

Build:

- Model registry.
- Provider adapters.
- Configurable default model.
- Automatic fallback.
- Retry handling.
- Rate-limit handling.
- Usage reporting.
- API failure reporting.
- Admin model configuration.

No dead configurations or fake success responses.

### 6.3 Nari editing capabilities

Users should be able to issue natural-language instructions such as:

- "Create a cinematic 45-second edit from these drama clips."
- "Make a powerful fight-scene edit with speed ramps."
- "Create a romantic K-drama edit using this OST."
- "Synchronize the transitions to the music."
- "Add dramatic subtitles and a cinematic color grade."
- "Create an anime opening-style edit."
- "Make a 9:16 TikTok edit from this footage."

Nari must be able to:

1. Understand the user's editing request.
2. Inspect available footage and metadata.
3. Analyze scenes and relevant visual content.
4. Identify usable moments.
5. Build a structured editing plan.
6. Select clips and timestamps.
7. Arrange clips on the timeline.
8. Apply transitions.
9. Apply filters and effects.
10. Generate and position text.
11. Synchronize audio and beats.
12. Generate captions where supported.
13. Configure export settings.
14. Create an editable StudioProject.
15. Preview the result.
16. Allow users to request revisions.

### 6.4 Structured execution

Nari must not directly invent arbitrary timeline JSON.

Create validated editing tools that operate through StudioEngine.

Examples:

- `analyzeMedia()`
- `selectClips()`
- `splitClip()`
- `trimClip()`
- `reorderClips()`
- `addTransition()`
- `applyFilter()`
- `addText()`
- `addKeyframe()`
- `addAudioTrack()`
- `synchronizeToBeats()`
- `generateCaptions()`
- `configureExport()`
- `renderProject()`

Every action must return a real execution result.

Nari must distinguish between:

- Proposed changes.
- Successfully applied changes.
- Failed operations.
- Completed exports.

It must never claim that an edit was created when the engine did not execute it.

### 6.5 Nari user experience

Create a dedicated editing assistant experience inside Hallyu Cut.

Users should be able to:

- Describe the edit.
- Attach or select footage.
- Select a creative style.
- Preview Nari's proposed direction.
- Watch Nari execute the edit.
- Inspect the resulting timeline.
- Modify individual decisions.
- Ask Nari to revise the project.

Nari-generated projects must remain fully editable manually.

Nari must use the same StudioProject format as human-created projects.

---

## PART 7 — EXECUTION ROADMAP

Execute the reconstruction in five sequential phases.

Do not skip phases.

Do not start all five simultaneously.

### PHASE 1 — FOUNDATION AND EAS DEVELOPMENT CLIENT

**Objectives:**

- Inspect the complete codebase.
- Verify Expo version.
- Configure expo-dev-client.
- Install compatible Skia dependencies.
- Establish StudioEngine interface.
- Harden StudioProject.
- Move editing gestures to Reanimated SharedValues.
- Establish native build configuration.
- Establish thumbnail caching.
- Establish waveform extraction architecture.
- Preserve existing Web functionality.

**Deliverables:**

- Successful EAS Android development build.
- Successful iOS build configuration.
- Working Web build.
- Unified project architecture.
- Functional basic timeline interactions.

Do not proceed until the foundation is verified.

### PHASE 2 — CAPCUT WORKBENCH UI/UX

Rebuild the editing interface.

Implement:

- Permanent video stage.
- Docked parameter trays.
- Multi-track timeline.
- Timeline zoom.
- Clip reordering.
- Accurate selection bounds.
- Inline text editing.
- Frame stepping.
- Unified audio controls.
- Undo/redo.
- Web keyboard shortcuts.
- Responsive layouts.

**Deliverable:** A professional editing workspace with functional core interactions.

### PHASE 3 — GPU SHADER AND PREVIEW ENGINE

Implement:

- Filters.
- HSL grading.
- Effects.
- Transitions.
- Masks.
- Blend modes.
- Chroma key.
- Overlay composition.
- Keyframe rendering.
- Speed effects.

Maintain preview/export parity.

Verify actual device performance rather than promising 60fps without measurement.

### PHASE 4 — NATIVE EXPORT, WEB EXPORT AND AUDIO STUDIO

Implement:

- Android Media3 export.
- iOS AVFoundation export.
- WebCodecs export.
- Hardware encoding where supported.
- Audio mixing.
- Full-duration audio support.
- Real waveform generation.
- Beat detection.
- Voice effects.
- Noise reduction.
- Automatic captions.
- Export progress and cancellation.

**CRITICAL:** Fix the 17-second audio export bug and remove arbitrary 30-second preview limitations from the full-track workflow.

Test long-duration music and video.

### PHASE 5 — NARI AI OPERATOR AND MODEL RECONSTRUCTION

This phase follows the four core engineering phases.

Implement:

- Removal of obsolete AI configurations.
- New provider/model registry.
- Gemini/GPT/Claude integration where available.
- Reliable model fallback.
- Media understanding.
- Editing-plan generation.
- Structured StudioEngine tools.
- Automated clip selection.
- Automated transitions.
- Music synchronization.
- Text and caption generation.
- Complete AI-generated projects.
- Revision workflows.
- Nari editing interface.
- End-to-end testing.

Nari must create actual editable projects, not just explain how a human could create them.

---

## PART 8 — NON-NEGOTIABLE ENGINEERING RULES

1. Inspect the actual repository before modifying anything.
2. Preserve working functionality.
3. Do not replace real functionality with placeholders.
4. Do not use mock export results.
5. Do not fake API integrations.
6. Do not claim a feature works without testing it.
7. Do not silently remove existing capabilities.
8. Do not introduce unnecessary backend services.
9. Keep Web, Android and iOS project compatibility.
10. Keep Hallyu authentication and publishing integrations intact.
11. Optimize for real Android devices, including lower-memory devices.
12. Avoid unnecessary background processing and memory consumption.
13. Ensure crash-safe project saving.
14. Ensure exports are playable and have correct duration.
15. Document major architectural changes.

### Testing requirements

Test:

- Project creation.
- Project reopening.
- Media import.
- Timeline editing.
- Undo/redo.
- Multiple video tracks.
- Multiple audio tracks.
- Full-length music.
- Audio synchronization.
- Filters.
- Transitions.
- Keyframes.
- Captions.
- Chroma key.
- Native export.
- Web export.
- Hallyu publishing.
- Nari-generated projects.

Test actual output files, not just UI button states.

---

## PART 9 — HOW TO WORK

Begin with Phase 1.

First inspect the repository and establish the actual technical baseline.

Then begin implementing Phase 1 immediately.

Maintain a concise implementation record containing:

- Files inspected.
- Files modified.
- Dependencies installed.
- Architecture changes.
- Features completed.
- Tests passed.
- Bugs discovered.
- Remaining blockers.

At the completion of each phase:

1. Run the available tests.
2. Build the affected platforms.
3. Verify the actual functionality.
4. Report completed work.
5. Identify unresolved issues.
6. Move to the next phase only after the current phase is sufficiently stable.

Do not spend the entire task writing audits and reports.

Do not stop after producing a plan.

**THE OBJECTIVE IS A COMPLETED, FUNCTIONAL, PREMIUM VIDEO EDITING PRODUCT INTEGRATED WITH HALLYU AND POWERED BY AN ACTUAL NARI AI EDITING OPERATOR.**

**Start Phase 1 now.**

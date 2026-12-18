# Hallyu Cut --- Complete Product, Editing Engine & UI/UX Implementation Master Prompt

**Project:** Hallyu\
**Module:** Hallyu Cut\
**Objective:** Turn Hallyu Cut into a polished, mobile-first,
CapCut-class entertainment video editor with a genuinely intelligent
Nari AI editing workflow, a complete editable project model, dependable
preview, and verified export.

------------------------------------------------------------------------

## 0. Your assignment

You are working inside the existing Hallyu codebase. Your job is to
inspect, repair, redesign, and implement Hallyu Cut as a real product,
not to produce a proposal, mock-up, feature checklist, or disconnected
demo.

Deliver the complete Hallyu Cut experience described in this document
while preserving the rest of Hallyu.

The target is a powerful phone-first editor suitable for creating: -
K-drama, C-drama, anime, Hollywood and other entertainment edits. -
Character edits, ship edits, actor/idol edits, fan-made music videos and
OST edits. - Drama recaps, episode highlights, scene compilations,
reactions and meme edits. - Cinematic trailers, emotional edits, lyric
videos, transitions, velocity edits and short-form social videos. -
General user-created video projects, not only fandom content.

Do not reduce the scope because the current implementation is
incomplete. Do not claim that a feature is complete merely because a
button, catalogue entry, sheet, icon or data field exists. Implement the
actual editing behaviour, preview behaviour, project persistence and
export behaviour.

**Do not use Lovable.** Work in the connected Hallyu repository and its
existing stack. Do not create a separate replacement app.

## 1. Non-negotiable engineering rules

1.  Start by inspecting the real repository, current branch, package
    scripts, app navigation, studio/editor components, project schema,
    media handling, export implementation, Supabase integration and
    existing tests.
2.  Preserve working Hallyu functionality. Do not rewrite unrelated
    authentication, feed, profiles, messaging, notifications, Nari
    Operator, or backend systems.
3.  Do not replace working components with static mock-ups or hard-coded
    sample data.
4.  Do not introduce fake buttons, fake progress, fake rendering, fake
    AI analysis, simulated uploads, fabricated assets or success
    messages.
5.  Every visible control must work, be clearly disabled with a real
    reason, or be removed from the UI until its functionality exists. No
    decorative controls pretending to be functional.
6.  Reuse existing dependencies and infrastructure when viable. Do not
    add a paid API or new cloud provider merely because it is
    convenient. Do not assume an API key exists.
7.  Do not expose API keys, service-role credentials, storage
    credentials or provider secrets in the client bundle or mobile APK.
    Server-side secrets belong in secure backend configuration.
8.  Do not silently substitute a different export path when the selected
    export mode is unsupported. Explain the limitation and offer a valid
    supported route.
9.  Keep projects editable. Do not flatten a project into one video file
    until the user explicitly exports.
10. Maintain compatibility with the existing app's Android and web
    targets. Do not break the Expo/React Native application to make a
    web-only editor.
11. Respect low-memory Android devices, including devices with
    approximately 2 GB physical RAM. Avoid loading full-resolution
    copies of every source clip into memory.
12. Use strict TypeScript types, clear error handling, predictable state
    transitions and testable modules.
13. Do not delete user projects, source media, saved drafts, or existing
    user data during migrations or cleanup.
14. Do not change production database structures destructively. Any
    required migration must be additive, reversible where practical,
    protected by correct RLS, and documented.
15. Do not declare the task finished until the acceptance tests and
    evidence requirements in this prompt have been met.

If repository permissions prevent writing or committing, do not pretend
changes were made. Report the exact blocker, files inspected, and work
that remains possible.

## 2. Product vision and experience

Hallyu Cut should feel like a serious creative tool inside a premium
entertainment community.

The editing experience should take inspiration from the usability and
capability of leading mobile editors, including CapCut, without copying
their branding or visual identity.

The product must feel: - Premium, cinematic, precise and responsive. -
Dark-first, with Hallyu's established visual language and restrained
electric-blue/liquid-glass accents. - Built for touch, thumb reach and
portrait phone use. - Dense enough to expose real editing power, but
organised so beginners are not overwhelmed. - Fast on ordinary Android
hardware. - Consistent across the editor, asset browser, effect gallery,
Nari assistant and export flow.

Avoid: - Generic AI-dashboard design. - Purple-gradient AI styling. -
Oversized empty cards and excessive blank space. - Desktop-first layouts
squeezed into a phone. - Endless horizontal chip lists as a substitute
for visual effect previews. - Tool sheets that hide the actual footage
while the user is trying to make a visual decision. - Tiny touch
targets, unreadable labels, decorative glass effects that reduce
contrast, and unnecessary animation. - A blank editor state that gives
no clear next action.

## 3. Full editor information architecture

Build the editor around these primary areas:

1.  **Create / Import:** Start a project, import media, record footage,
    open a recent draft or start from a template.
2.  **Editing workspace:** Video preview, timeline, track controls,
    editing tools and project controls.
3.  **Media library:** Imported video, photos, audio, voiceovers,
    downloaded assets, generated assets and project media.
4.  **Effects and transitions browser:** Categorised visual catalogue
    with animated previews and a way to audition items on the current
    footage.
5.  **Text and captions studio:** Titles, subtitles, animated text,
    lyric captions and typography presets.
6.  **Audio studio:** Music, sound effects, voiceover, volume, fades,
    waveform and beat tools.
7.  **Nari Cut:** AI footage understanding, edit proposal,
    review/approval, assisted editing and optional autopilot.
8.  **Export and share:** Quality settings, render progress, output
    validation, save and Hallyu publishing.
9.  **Project management:** Drafts, autosave, versions, duplicate,
    rename, recover and delete with confirmation.

Keep navigation shallow. The user should be able to return to the
timeline without losing their current selection or unsaved edits.

## 4. Mobile-first editing workspace --- highest UI/UX priority

The main editing screen must be purpose-built for portrait phones.

### 4.1 Workspace layout

Use this hierarchy:

-   **Top bar:** Back, project name, undo, redo, save/autosave status,
    preview/export action.
-   **Preview stage:** Large video canvas showing the current frame and
    selected composition.
-   **Playback controls:** Play/pause, current time, total duration,
    frame-step where supported, fullscreen preview and playback quality.
-   **Timeline ruler:** Time markings, zoom controls and current
    playhead time.
-   **Track area:** Visible clip thumbnails, audio waveforms and overlay
    tracks.
-   **Selected-item inspector:** Contextual controls for the selected
    clip, audio, text, sticker, effect or transition.
-   **Bottom tool dock:** Media, Edit, Audio, Text, Effects,
    Transitions, Captions, Overlay, Filters, Adjust, Mask, Speed and
    Nari. Use sensible grouping and horizontal scrolling only where
    necessary.

The timeline must remain the centre of the editing workflow. Do not let
sheets and tool panels permanently obscure it.

### 4.2 Responsive behaviour

-   Portrait phones are the primary target.
-   Support landscape editing and fullscreen preview where useful.
-   Respect safe areas, Android navigation bars, notches and keyboard
    insets.
-   Use touch targets large enough for accurate trimming and dragging.
-   Provide haptic feedback only for meaningful actions and only where
    supported.
-   Avoid gesture conflicts between timeline scrolling, clip dragging,
    playhead movement and page navigation.
-   Support pinch-to-zoom on the timeline, horizontal scrolling,
    vertical track scrolling, and accurate playhead scrubbing.
-   Keep selected clip and playhead visible after tool changes.
-   Preserve scroll position and selection when opening and closing tool
    panels.
-   Use adaptive density for smaller screens rather than shrinking
    everything.

### 4.3 Preview stage

-   Display the actual composition at the selected aspect ratio.
-   Render overlays, text, stickers, filters, effects and transitions as
    they will appear in the output, within the capabilities of the
    preview renderer.
-   Show selection outlines and transform handles only while editing an
    item.
-   Support drag, pinch scale and rotation for overlays.
-   Provide a clean playback mode without editing handles.
-   Offer proxy/low-resolution preview when necessary for performance.
-   Clearly distinguish preview quality from final export quality.
-   Never show a placeholder frame when the real frame is available.

### 4.4 Timeline interaction

Implement: - Thumbnail filmstrip for video and image clips. - Separate
audio waveform lanes. - Separate overlay lanes for text, stickers,
images and supported visual elements. - Track labels, visibility,
mute/lock controls where relevant. - Clip selection, multi-selection
where practical, reorder, duplicate and delete. - Accurate playhead
scrubbing and snapping. - Timeline zoom in/out and fit-to-project. -
Ruler and timecode. - Clip edge trimming with visible handles. - Split
at playhead. - Ripple delete and insert behaviour where supported. -
Drag-and-drop clip ordering. - Undo/redo for timeline operations. -
Clear selected-clip state. - Context menus or action trays for
clip-specific operations. - Track height controls where useful. - Safe
handling of long projects and many clips.

A filmstrip that only looks like a timeline is not sufficient. All
timeline interactions must update the real project model.

## 5. Media import, capture and asset management

Implement: - Multi-select video import. - Multi-select photo import. -
Mixed photo/video selection. - In-app camera recording where supported
by the current platform. - Audio/music import. - Voice recording and
voiceover capture. - Import progress, cancellation and clear errors. -
File type, duration, resolution, frame rate and file-size metadata. -
Thumbnail generation. - Audio waveform generation. - Media deduplication
where practical. - Missing-file detection and relink workflow. - Project
media management. - Recent media and favourites. - Search, sort and
filter. - Asset categories: Video, Photos, Audio, Voiceovers, Stickers,
Text assets, Generated assets and Downloads. - Preview media before
adding it to the timeline. - Replace media while preserving applicable
clip edits. - Remove media from a project without accidentally deleting
the original source file. - Handle permissions and Android scoped
storage correctly.

Support common formats based on actual platform/decoder support. Do not
advertise a format unless it can be imported and edited reliably.

## 6. Core clip editing

For video and image clips, implement: - Trim start and end. - Split at
playhead. - Delete. - Duplicate. - Reorder. - Replace source. - Crop. -
Resize and reposition. - Rotate and flip. - Fit, fill and stretch modes
with clear labels. - Freeze frame. - Reverse playback where the engine
supports it. - Clip opacity. - Clip volume. - Fade in and fade out. -
Clip-level filters and effects. - Clip-level speed. - Clip duration
controls for still images. - Basic stabilisation only if a real
implementation is available. - Clip-level transform reset. - Copy/paste
attributes where practical. - Multi-clip selection and batch operations
where practical.

Maintain precise source in/out points and timeline positions. Avoid
cumulative rounding errors.

## 7. Speed and velocity editing

Implement: - Speed presets from 0.25x to 4x at minimum. - Smooth slow
motion where source frame rate and renderer permit it. - Speed ramp
curves. - Custom speed points. - Freeze/hold sections. - Reverse. -
Velocity presets such as smooth ramp, fast-in/slow-out,
slow-in/fast-out, pulse and beat-hit. - Preview of the speed curve. -
Audio pitch preservation option where supported. - Clear indication when
optical-flow interpolation is unavailable. - Correct duration
recalculation and audio synchronisation.

Speed changes must affect the real timeline and export, not just a label
in the inspector.

## 8. Transitions catalogue and behaviour

Provide a visual transition browser, organised by category.

### Core transitions

-   Cut
-   Crossfade
-   Fade to black
-   Fade from black
-   Fade to white
-   Fade from white
-   Dissolve

### Directional and movement transitions

-   Slide left
-   Slide right
-   Slide up
-   Slide down
-   Push left
-   Push right
-   Push up
-   Push down
-   Wipe left/right/up/down
-   Split wipe
-   Blinds

### Zoom and camera transitions

-   Zoom in
-   Zoom out
-   Camera push
-   Pull back
-   Whip pan
-   Motion blur sweep
-   Spin
-   Rotation
-   Shake transition

### Stylised transitions

-   Glitch
-   RGB split
-   VHS distortion
-   Film burn
-   Light leak
-   Flash
-   Heart iris
-   Star iris
-   Circle iris
-   Pixel dissolve
-   Mosaic reveal
-   Blur dissolve
-   Lens flare
-   Shutter
-   Strobe
-   Paper/film texture reveal

### Transition controls

-   Duration.
-   Direction.
-   Intensity where applicable.
-   Easing curve where applicable.
-   Preview on the actual adjacent clips.
-   Apply, replace and remove.
-   Copy transition to selected cuts.
-   Apply to all compatible cuts.
-   Compatibility warning where an effect cannot be rendered.
-   Export parity: the transition shown in preview must be present in
    the final output.

Do not list a transition as available unless it has a real preview and
render implementation or is clearly labelled as
preview-only/unsupported.

## 9. Video effects catalogue

Build a rich effects library with categories and searchable items.

### 9.1 Glitch and digital

-   Digital glitch
-   RGB split
-   Chromatic aberration
-   Pixel sorting
-   Datamosh-style distortion where technically supported
-   Scanlines
-   VHS tracking
-   VHS noise
-   Digital noise
-   Signal interruption
-   Pixelate
-   Mosaic
-   Posterise
-   Digital shake
-   Frame stutter
-   Ghosting
-   Echo frames
-   Screen tearing
-   Compression artefact style

### 9.2 Cinematic and lens

-   Film grain
-   Film dust
-   Scratches
-   Light leak
-   Lens flare
-   Bloom
-   Halation
-   Vignette
-   Focus blur
-   Gaussian blur
-   Motion blur
-   Tilt shift
-   Depth-style blur where supported
-   Anamorphic flare
-   Film gate weave
-   Film burn

### 9.3 Atmosphere and particles

-   Rain
-   Snow
-   Falling petals
-   Floating hearts
-   Sparkles
-   Dust particles
-   Bokeh
-   Smoke
-   Fog
-   Embers
-   Fire sparks
-   Light rays
-   Star field
-   Confetti
-   Floating particles

### 9.4 Action and impact

-   Impact shake
-   Camera shake
-   Speed lines
-   Flash impact
-   Shockwave
-   Radial blur
-   Zoom burst
-   Motion streaks
-   Strobe
-   Jitter
-   Frame punch
-   Screen pulse

### 9.5 Artistic and stylised

-   Mirror
-   Kaleidoscope
-   Duotone
-   Posterise
-   Sketch
-   Comic-book look
-   Halftone
-   Thermal palette
-   Infrared look
-   Neon edge
-   Silhouette
-   Double exposure
-   Split screen
-   Reflection
-   Dream blur

### 9.6 Romantic and emotional

-   Soft glow
-   Heart bokeh
-   Dream haze
-   Petal drift
-   Light sparkle
-   Warm bloom
-   Soft focus
-   Gentle film grain
-   Romantic flare

### 9.7 Horror, thriller and suspense

-   Cold distortion
-   Flicker
-   Shadow pulse
-   VHS horror
-   Signal loss
-   Dark vignette
-   Glitch stutter
-   Desaturated thriller
-   Flash frame
-   Distorted echo

Every effect must have: - A clear name and category. - An animated
preview that demonstrates its motion. - A preview using the current clip
where possible. - Adjustable parameters when appropriate. - Apply,
adjust, disable and remove actions. - A real project representation. -
Preview renderer support. - Export renderer support or an explicit
compatibility warning. - Performance classification for mobile devices.

## 10. Filters and colour grading

Include: - Original - Hallyu Rose - Seoul Nights - Drama Warm -
Melodrama - Thriller Green - Nostalgia - VHS - Noir - Black and White -
Pastel - Neon - Kodak-inspired film look - Cold Blue - Golden Hour -
Bloom - Cinematic Teal - Warm Skin - Cool Shadow - Desaturated Drama -
High Contrast - Soft Contrast - Vintage Fade - Night Scene - Anime Pop

Also provide manual adjustments: - Exposure. - Brightness. - Contrast. -
Saturation. - Temperature. - Tint. - Highlights. - Shadows. - Whites. -
Blacks. - Sharpen. - Fade. - Vignette. - Grain. - HSL controls where
practical. - Curves where practical.

Provide before/after comparison, reset, copy/paste grade and save custom
presets. Ensure colour settings persist in the project and render
consistently.

## 11. Keyframes, animation and motion

Support keyframes for applicable properties: - Position X/Y. - Scale. -
Rotation. - Opacity. - Crop/transform. - Volume. - Effect parameters. -
Blur/intensity. - Text and sticker properties. - Mask parameters where
supported.

Provide: - Add, move and delete keyframes. - Keyframe timeline
markers. - Linear, ease-in, ease-out, ease-in-out and supported custom
easing. - Interpolation preview. - Copy/paste keyframes where
practical. - Motion paths or visual transform interpolation. - Reset to
default. - Animated entrance and exit presets.

### Entrance presets

-   None
-   Fade
-   Slide up
-   Slide down
-   Slide left
-   Slide right
-   Pop
-   Typewriter
-   Blur
-   Zoom
-   Bounce
-   Spin
-   Reveal

### Exit presets

-   None
-   Fade
-   Slide up/down/left/right
-   Zoom
-   Blur
-   Spin
-   Shrink
-   Dissolve

Animations must be deterministic and render consistently.

## 12. Text, titles, captions and typography

Provide: - Basic text. - Title. - Subtitle. - Credits. - Dialogue
captions. - Lyric captions. - Karaoke-style word highlighting. -
Typewriter text. - Character labels. - Episode labels. - Watermarks. -
Multi-line text. - Multiple text layers.

Text styling: - Font family. - Font size. - Weight. - Colour. - Gradient
where supported. - Stroke/outline. - Shadow. - Background. - Padding. -
Alignment. - Letter spacing. - Line spacing. - Text box width and
position. - Rotation. - Opacity. - Text animation. - Entrance and
exit. - Per-word or per-character animation where supported.

Presets: - Drama Sub - Bold Pop - Caption - Title - Credit - Neon Sign -
Stamp - Karaoke - Typewriter - Cinematic Minimal - Retro Subtitle -
Impact Caption - Soft Romance - Thriller Title

Support custom fonts only when licensing and platform support are
respected. Prevent text clipping and ensure preview/export font
consistency.

## 13. Stickers, overlays and graphics

Implement: - Emoji stickers. - Hallyu-branded stickers. - Decorative
graphics. - Shapes. - Arrows. - Frames. - Borders. - Speech bubbles. -
Reaction graphics. - Animated stickers. - Image overlays. - Video
overlays. - Picture-in-picture. - Split-screen layouts. - Backgrounds
and canvas fills. - Solid colour, gradient and supported image/video
backgrounds.

Controls: - Position. - Scale. - Rotation. - Opacity. - Layer order. -
Duration. - Entrance/exit. - Keyframes. - Duplicate. - Lock/hide. -
Replace asset. - Delete.

## 14. Masking, compositing and chroma key

Implement where supported by the actual editing engine: - Rectangle
mask. - Circle mask. - Linear mask. - Radial mask. - Split mask. -
Feather. - Invert. - Mask position, size and rotation. - Keyframed mask
movement. - Chroma key/green screen. - Key colour selection. -
Similarity/tolerance. - Edge softness. - Spill suppression. - Background
replacement. - Layer blending modes where supported. -
Picture-in-picture. - Split-screen composition.

Do not expose controls that have no effect in the rendered output.

## 15. Motion tracking and camera tools

Provide a capability-aware plan for: - Point tracking. - Object
tracking. - Face tracking where privacy and platform rules permit. -
Attach text/stickers to tracked points. - Stabilisation. - Reframe for
portrait/landscape. - Auto-centre subject. - Follow subject. - Motion
path editing.

If tracking requires a model or heavy processing, run it as a
cancellable background task and show genuine progress. Do not fake
tracking with a fixed overlay.

## 16. Audio and sound design studio

Support multiple audio tracks and implement: - Music import. -
Sound-effect import. - Voiceover recording. - Multiple audio clips. -
Trim, split, move, duplicate and delete. - Volume. - Fade in/out. -
Audio waveform. - Mute. - Audio ducking where supported. - Noise
reduction only when a real implementation exists. - Pitch adjustment
where supported. - Speed synchronisation. - Audio extraction from video
where permitted. - Voiceover retakes. - Audio clip looping where
appropriate. - Beat markers. - Beat detection. - Beat-sync editing
assistance. - Sound-effect categories. - Preview and audition. - Audio
mixing and clipping protection. - Project-level audio settings.

### Music library requirement

The music experience must not be artificially restricted to a tiny
hard-coded list of songs. Support user-imported music and a scalable
catalogue/provider architecture. Any third-party music catalogue must
respect licensing, territory restrictions, attribution and usage rights.
Do not scrape or redistribute copyrighted music without permission. Show
source and usage restrictions where relevant.

## 17. Captions, speech and language tools

Support: - Speech-to-text captions where a configured provider or local
implementation exists. - Manual caption editing. - Caption timing
adjustment. - Subtitle import where supported. - SRT/VTT import and
export where supported. - Language selection. - Translation assistance
where configured. - Karaoke word timing where supported. - Speaker
labels where supported. - Caption style presets. - Caption positioning
and safe-area preview.

Never claim speech recognition or translation ran when no provider was
called or no result was received.

## 18. Nari Cut --- genuine AI editing assistant

Nari is not a decorative chatbot. Nari must act as an intelligent
editing assistant that can understand the user's footage, propose a
coherent edit and manipulate a real editable project through approved
tools.

### 18.1 Footage understanding

Nari must be able to inspect actual uploaded footage, not only
filenames, durations and clip indexes.

Build a privacy-aware analysis pipeline using the capabilities available
in the existing stack: - Extract representative frames or sampled frame
sequences. - Extract audio or speech when permitted. - Analyse scene
changes. - Identify visual subjects, actions, settings and mood where
the selected model can support it. - Detect dialogue and meaningful
audio moments where supported. - Identify candidate highlights and
timestamp ranges. - Understand the user's text instruction alongside the
actual media evidence. - Preserve clip-to-source mapping and exact
timestamps. - Report uncertainty rather than inventing what happens in a
clip.

Use existing configured AI gateways and providers where possible. Do not
hard-code one vendor into the editor's core architecture. Do not require
a new paid API key without documenting the dependency and asking for the
necessary setup. If no visual model is configured, clearly state that
footage analysis is unavailable instead of pretending to analyse it.

### 18.2 Nari editing workflow

Provide two clear modes:

**Review before editing** 1. User imports footage. 2. User opens Nari
Cut. 3. User describes the desired edit, mood, platform, duration, music
preference and any creative constraints. 4. Nari analyses the actual
footage. 5. Nari produces a structured edit proposal. 6. User reviews
selected moments, clip order, timing, transitions, effects, text, audio
and output format. 7. User can accept, reject or edit individual
decisions. 8. On approval, Nari applies the plan to the editable
project. 9. User can inspect and modify every edit on the timeline. 10.
User exports when satisfied.

**Autopilot** - User explicitly enables "Continue without approval". -
Nari analyses the footage, creates the plan, applies it and prepares the
project automatically. - User can pause, cancel or take control. - Nari
must not publish, overwrite source media, delete projects or spend money
without separate permission. - Show an action summary and provide undo.

### 18.3 Nari proposal format

Return a validated structured plan, not free-form prose alone.
Include: - Project title and creative direction. - Target aspect ratio
and intended platform. - Target duration. - Source clip IDs. - Selected
source in/out timestamps. - Clip order. - Trim decisions. - Speed
decisions. - Transition at each cut. - Filter and effect choices. -
Text/caption content and timing. - Sticker/overlay decisions. -
Music/audio plan. - Keyframe and animation instructions. - Reason for
major creative choices. - Confidence/uncertainty notes. - Unsupported
operations. - Expected render compatibility.

Validate all IDs, timestamps, durations, supported effect names and
project references before applying the plan. Never trust model-generated
IDs without checking them against the current project.

### 18.4 Nari controls and communication

Nari must support: - "Make this a 30-second emotional edit." - "Find the
best fight scenes." - "Make a dramatic character introduction." -
"Create a romantic ship edit." - "Sync the cuts to the beat." - "Use the
best moments from all these clips." - "Make it look like a cinematic
trailer." - "Keep the original dialogue but add music." - "Use fewer
effects." - "Change the ending." - "Undo your last change." - "Explain
why you selected this scene."

Nari must understand follow-up instructions in project context and
operate on the correct project. Every action must be visible in the
timeline and undoable where possible.

### 18.5 Nari safety and reliability

-   Do not upload user footage to external services without clear
    disclosure and consent.
-   Respect provider limits, data retention and user privacy.
-   Do not claim a clip was visually analysed if only metadata was read.
-   Do not invent timestamps or scene descriptions.
-   Do not overwrite user edits without confirmation.
-   Keep a log of actions and errors.
-   Provide cancel and retry.
-   Handle provider timeout, rate limit, missing key and invalid
    response gracefully.
-   Keep the editor usable when Nari is unavailable.

## 19. Templates and creative styles

Provide editable templates for: - Reaction Edit. - Ship Moment. - Glitch
Intro. - Drama Recap. - OST Fan MV. - Idol Cam. - Character
Introduction. - Villain Introduction. - Fight Scene. - Slow Motion
Romance. - Emotional Goodbye. - Episode Highlights. - Cinematic
Trailer. - Anime AMV. - Actor/Idol Appreciation. - Before-and-After. -
Dialogue Edit. - Lyric Video. - Fan Theory/Commentary. - Meme Edit.

Templates must create editable timeline elements. They must not flatten
everything into a non-editable video. Clearly identify missing media and
allow replacement.

## 20. Animated effect and transition preview gallery

This is a mandatory product feature, not a visual extra.

The gallery must: - Show each effect/transition through a short looping
animation or representative animated preview. - Show the visual
difference between presets. - Allow audition on the user's current clip
or adjacent clips. - Provide category filters, search and favourites. -
Show the selected item clearly. - Expose adjustable settings. - Avoid
loading every animation simultaneously. - Pause off-screen previews. -
Use lightweight preview assets and cache them. - Provide reduced-motion
support. - Work on low-memory Android devices. - Clearly mark
unavailable or export-incompatible items.

A row of names, emoji or static icons is not an animated preview
gallery.

## 21. Export and rendering

The export system must be reliable and truthful.

### Export settings

-   720p and 1080p at minimum, subject to actual device/renderer
    support.
-   Aspect ratio selection.
-   Frame rate options based on source and renderer support.
-   Quality/bitrate options where supported.
-   Audio settings.
-   File format and output size estimate where available.
-   Device storage check.
-   Export destination.
-   Save to device.
-   Share sheet.
-   Publish to Hallyu through the existing supported publishing flow.

### Render experience

-   Real progress based on actual renderer status.
-   Cancel where supported.
-   Retry after recoverable failure.
-   Keep project editable after failure.
-   Prevent accidental duplicate exports.
-   Release temporary files and resources.
-   Validate the resulting file.
-   Verify output duration, resolution, audio presence and playable
    video stream.
-   Display a useful error with recovery steps.

### Renderer requirements

Inspect the current native and web export implementations before
choosing an approach. The existing Android export code attempted to load
`react-native-ffmpeg`, which was not present in the inspected package
dependencies. Do not assume that dependency works or silently report
successful exports.

Choose a maintainable rendering architecture compatible with the current
app. It may use a properly supported native rendering library, a
supported platform renderer, or a secure server-side renderer if the
project already has or can safely support one. Compare actual platform
support, maintenance, cost, privacy, file-size limits and output quality
before selecting.

Every advertised effect, transition, text animation, overlay and audio
operation must have a corresponding export implementation. Maintain a
compatibility matrix between: - Preview renderer. - Android renderer. -
Web renderer. - Server renderer, if used.

Never show an effect as fully supported if it disappears from the final
output.

## 22. Project model, autosave and recovery

Use a typed, versioned, serialisable project model.

It must represent: - Project metadata. - Canvas size and aspect ratio. -
Source media references. - Timeline duration and frame/timebase. -
Tracks and track order. - Video/image/audio clips. - Clip source ranges
and timeline positions. - Transforms and crop. - Speed curves. - Filters
and adjustments. - Effects and parameters. - Transitions. - Text,
captions and stickers. - Masks and overlays. - Keyframes. - Audio
settings. - Template origin. - Nari-generated plan and action history,
where appropriate. - Renderer compatibility information.

Implement: - Autosave with debouncing and safe flush on
navigation/backgrounding. - Manual save status. - Project
versioning/schema migrations. - Undo/redo history. - Recovery after app
crash. - Draft duplication. - Rename. - Delete with confirmation. -
Missing media recovery. - Conflict-safe persistence. - Local-first draft
handling if the existing architecture supports it. - Supabase
persistence only through the existing secure architecture and RLS.

Do not store large video blobs in ordinary database rows. Use
appropriate file/storage handling already established by the app.

## 23. Hallyu-exclusive features

Make Hallyu Cut feel native to the Hallyu community.

Include: - Hallyu worlds and entertainment categories. -
Drama/film/anime metadata attachment when the user chooses it. - Title,
season, episode and character labels. - Character/actor-focused edit
templates. - OST and fan-MV workflows. - Hallyu-branded title and
sticker packs. - Optional Hallyu watermark, off by default unless the
user chooses it. - Export-to-post flow that preserves the finished video
and opens the existing Hallyu composer. - Optional caption/description
suggestions from Nari. - Optional community sharing preview.

Do not force a drama title, watermark, public post or Hallyu metadata
onto general-purpose projects.

## 24. Performance and low-end Android strategy

Treat performance as a core feature.

-   Use thumbnail proxies rather than repeatedly decoding
    full-resolution media.
-   Generate preview proxies at appropriate resolutions.
-   Decode only the frames needed for the visible preview.
-   Avoid retaining every source frame in memory.
-   Use virtualised timeline rendering for long projects.
-   Lazy-load effect preview assets.
-   Pause off-screen animations.
-   Cache thumbnails and waveforms with bounded storage.
-   Release decoder, player and native resources on project changes and
    screen exit.
-   Use background tasks for expensive analysis and rendering.
-   Keep the UI responsive during imports, waveform generation, AI
    analysis and export.
-   Handle app backgrounding, low storage and memory pressure.
-   Provide a lower preview quality mode.
-   Avoid unnecessary re-renders and large state objects.
-   Profile on a low-end Android device or realistic constrained
    emulator.
-   Provide clear fallback behaviour when a device cannot support a
    feature.

Do not solve performance by silently removing major product features.
Use progressive rendering, proxies, background processing and
capability-aware fallbacks.

## 25. Accessibility and interaction quality

-   Readable typography and sufficient contrast.
-   Clear selected, disabled, loading, error and success states.
-   Screen-reader labels for controls.
-   Keyboard support on web.
-   Reduced-motion option.
-   No reliance on colour alone to convey state.
-   Consistent back behaviour.
-   Confirmation for destructive actions.
-   Undo for reversible actions.
-   Tooltips/help text for advanced features.
-   Onboarding that teaches the actual editor without blocking
    experienced users.

## 26. Architecture and implementation boundaries

Before changing code, map the current implementation and identify: -
Existing editor route and navigation. - Preview component and playback
engine. - Timeline and gesture handling. - Project schema and
persistence. - Media import/capture pipeline. - Effects/transitions
catalogues. - Preview effect renderer. - Native export engine. - Web
export engine. - Nari AI gateway and structured plan implementation. -
Existing storage and Supabase policies. - Existing tests and CI
workflows.

Refactor into clear modules where needed: - Project state/model. -
Timeline operations. - Media ingestion. - Preview/composition
renderer. - Effects/transitions registry. - Effect preview gallery. -
Audio processing. - Nari analysis/planning. - Nari plan
validation/application. - Export orchestration. - Project
persistence/recovery.

Do not create duplicate parallel implementations when an existing module
can be repaired and extended.

Keep the project model independent of any one AI provider or render
provider. Use adapters and explicit capability declarations.

## 27. Required feature registry and compatibility system

Create a central feature registry that records, for every effect,
transition, filter, animation and editing operation: - Stable ID. -
Display name. - Category. - Parameters and defaults. - Preview
implementation. - Export implementation. - Platform support. -
Performance cost. - Compatibility requirements. - Availability status.

The UI must read from this registry. Do not maintain unrelated lists
that drift out of sync.

The registry must prevent unsupported items from being applied to a
project or must clearly label them as unavailable. Preview and export
must use the same underlying definitions wherever technically possible.

## 28. Testing strategy

Write and run tests for:

### Project and timeline

-   Create/open/save project.
-   Import multiple media assets.
-   Trim/split/reorder/delete/duplicate.
-   Timeline zoom and playhead calculations.
-   Undo/redo.
-   Autosave and crash recovery.
-   Schema migration.
-   Missing media recovery.

### Editing operations

-   Crop/resize/rotate.
-   Speed changes and duration calculations.
-   Keyframe interpolation.
-   Text/sticker overlays.
-   Audio volume/fades.
-   Filters/effects/transitions.
-   Masks/chroma key where implemented.

### Nari

-   Actual footage analysis path.
-   Metadata-only fallback must not be misrepresented as visual
    analysis.
-   Structured plan validation.
-   Invalid clip IDs and timestamps rejected.
-   Approval workflow.
-   Autopilot opt-in.
-   Cancel and retry.
-   Undo Nari-applied operations.
-   Provider timeout and rate-limit handling.
-   No configured provider handling.

### Rendering

-   Export a short multi-clip project.
-   Export with transitions.
-   Export with effects and filters.
-   Export with text and stickers.
-   Export with audio.
-   Verify video stream, audio stream, duration and resolution.
-   Confirm preview/export parity.
-   Confirm unsupported effects are not silently dropped.
-   Confirm cancelled/failed exports do not corrupt the project.

### UI and device

-   Portrait phone layout.
-   Small-screen layout.
-   Landscape preview.
-   Safe areas and keyboard.
-   Timeline gestures.
-   Tool panel navigation.
-   Low-memory behaviour.
-   Accessibility and reduced motion.

Use unit, integration and end-to-end tests appropriate to the existing
stack. Do not report tests as passed unless they were actually run and
their results were inspected.

## 29. Delivery phases

Implement in coherent phases, but do not treat a phase as permission to
stop at a mock-up.

**Phase 1 --- Source audit and protection** - Map current code and
working behaviour. - Identify broken, partial and missing
functionality. - Record existing data and migration risks. - Establish
baseline build and test results.

**Phase 2 --- Core editor and mobile UX** - Complete the editing
workspace. - Fix preview, timeline, gestures, selection and tool
navigation. - Implement real project state and undo/redo.

**Phase 3 --- Editing tools** - Implement media operations, speed, text,
stickers, audio, filters, effects, transitions, masks and keyframes. -
Build the central feature registry. - Build animated preview galleries.

**Phase 4 --- Nari Cut** - Implement real footage sampling/analysis. -
Implement structured plan generation and validation. - Implement
review/approval and explicit autopilot. - Apply edits to the editable
project with undo.

**Phase 5 --- Rendering and export** - Replace or repair the unreliable
export path. - Implement preview/export parity. - Add export validation
and recovery.

**Phase 6 --- Persistence, performance and Hallyu integration** -
Complete autosave, recovery, media management and Hallyu publishing
integration. - Optimise for low-end Android.

**Phase 7 --- Verification and release readiness** - Run all relevant
tests. - Build Android and web targets. - Verify actual workflows on
device/emulator. - Record remaining limitations honestly.

## 30. Acceptance criteria --- definition of done

Hallyu Cut is not complete until all of the following are true:

1.  A user can create a project and import multiple videos and photos.
2.  The editor displays real footage in the preview.
3.  The timeline displays real clip thumbnails and audio waveforms.
4.  The user can trim, split, reorder, duplicate and delete clips.
5.  The user can add multiple tracks and manage overlays.
6.  The user can add text, captions, stickers, music and voiceover.
7.  Speed changes, filters, effects, transitions and keyframes work in
    the actual project.
8.  The effects and transitions browser contains animated
    demonstrations, not only names or icons.
9.  A selected effect/transition can be previewed on the user's footage.
10. The preview reflects the actual project state.
11. The export includes the edits shown in preview.
12. The resulting file is validated and playable.
13. The project remains editable after export.
14. Nari can inspect actual footage when a visual-analysis provider is
    configured.
15. Nari produces a structured proposal with real clip IDs and timestamp
    ranges.
16. The user can approve or revise Nari's proposal before edits are
    applied.
17. Autopilot only runs after explicit user selection.
18. Nari's edits are visible on the timeline and can be undone.
19. The editor remains usable if Nari or an external provider is
    unavailable.
20. Autosave and recovery protect user projects.
21. The interface is usable on portrait Android phones and does not
    depend on desktop-sized layouts.
22. Low-memory behaviour is tested and documented.
23. Existing Hallyu features outside Hallyu Cut remain intact.
24. No fake controls, fabricated progress, unsupported export claims or
    silent feature omissions remain.

## 31. Required final report

When implementation is complete, provide a factual report with:

-   Repository and branch used.
-   Files changed.
-   Database migrations, if any.
-   Dependencies added or removed and why.
-   Features implemented.
-   Features repaired.
-   Features not implemented and the exact reason.
-   Tests actually run and results.
-   Android build result.
-   Web build result.
-   Device/emulator verification performed.
-   Export samples and validation results, if generated.
-   Nari analysis evidence, including whether actual frames/audio were
    analysed.
-   Known limitations.
-   Any required secrets or provider configuration, named but never
    exposing secret values.

Use three distinct statuses: - **Implemented and verified** -
**Implemented but not yet verified on device** - **Not implemented**

Do not use "production-ready", "100% complete" or "fully working" unless
the evidence supports it.

------------------------------------------------------------------------

# Final instruction

Build Hallyu Cut as a complete, editable, mobile-first video editor with
genuine AI-assisted editing. The visual design, timeline, effects
gallery, Nari workflow and export engine are all part of the same
product and must work together.

Do not stop after redesigning the screen. Do not stop after adding
feature names. Do not stop after generating an AI plan. Do not stop
after making the preview look convincing.

The finished experience must let a real user import footage, edit it,
preview it, save an editable project, use Nari intelligently, and export
a playable video containing the actual edits.

Preserve Hallyu. Build the editor properly. Verify what you build.

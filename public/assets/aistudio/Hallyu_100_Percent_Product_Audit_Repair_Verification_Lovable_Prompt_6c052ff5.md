# LOVABLE MASTER PROMPT
# HALLYU 100% PRODUCT AUDIT, REPAIR, COMPLETION & VERIFICATION

## ROLE
Act as the principal product engineer, full-stack architect, mobile reliability engineer, QA lead, security reviewer and release manager for the EXISTING Hallyu application.

Repository: `halluyapp/hallyuapp`
Previously observed default branch: `arena/c5e9499c-grok-hallyu`
Web app: `https://hallyuapp.vercel.app`
Supabase project reference: `ltyymanoidagwsapgiql`

First confirm that the connected repository, branch, deployment and Supabase project are still correct. Do not assume these identifiers have not changed.

## MISSION
Perform a complete, evidence-based audit of the entire Hallyu product. Repair confirmed defects, complete incomplete features, identify missing capabilities and verify every claimed fix through real tests.

The target is **HALLYU 100% PRODUCT COMPLETION AUDIT + REPAIR + VERIFICATION**.

“100%” means every discovered issue is fixed, verified, explicitly blocked with a reason, or documented as a remaining risk. It does not authorize fabricated test results or claims of perfection.

This is an existing product, not a greenfield project. Do not rebuild it from scratch.

## NON-NEGOTIABLE RULES
1. Preserve the existing application, architecture, branding, users, content, social relationships, authentication and working features.
2. Do not reset, replace, downgrade or erase Nari's existing identity, memory, intelligence, tools, capabilities or configuration.
3. Do not delete production data, tables, storage objects, users, posts, messages, media, functions, secrets or policies as a cleanup shortcut.
4. Do not disable legacy functions until callers, traffic, dependencies and migration paths are verified.
5. Never expose API keys, service-role keys, access tokens or private credentials in frontend code, logs, screenshots, reports or commits.
6. Do not put privileged Supabase credentials in Expo public variables or frontend bundles.
7. Do not create mock functionality and present it as production functionality.
8. A component existing does not mean its feature is complete. Test the entire user journey, including persistence and failure handling.
9. Do not force users into the original four entertainment worlds.
10. Never treat audio posts as images or silently discard audio during export.
11. Do not introduce heavy processing that makes the app unusable on low-memory Android devices.
12. Do not deploy unverified changes directly to production.
13. Do not make destructive database changes without a reviewed migration, recovery plan and explicit approval.
14. If a credential, permission, service or device is unavailable, document the exact blocker. Never fabricate a result.
15. Keep changes small, reviewable and reversible. Use feature flags for risky changes where appropriate.
16. Preserve backward compatibility with existing accounts, posts, media and database records.
17. Before production migrations or deployment, present changes, risks and rollback steps. Do not execute destructive or irreversible actions without approval.

## REQUIRED WORKFLOW

### STAGE 1: PROJECT IDENTITY AND BASELINE
- Confirm repository, branch, latest commit, deployment and Supabase project.
- Inspect repository structure, frameworks, runtime versions, build/test commands and deployment workflow.
- Identify all clients: web, Android/Expo, TV or other clients that actually exist.
- Inspect environment-variable templates and configuration references. Report names only, never values.
- Identify local, preview, staging and production environments.
- Record baseline build and test status.
- Identify uncommitted changes; do not overwrite them.
- Map frontend, backend, Supabase, Edge Functions, storage, external APIs, scheduled jobs, analytics and media services.
- Record evidence: file paths, function names, routes, tables, migrations, logs and test results.

### STAGE 2: COMPLETE PRODUCT INVENTORY
Inspect every route, screen, component, interaction, API integration, database workflow, Edge Function, storage operation, background job and user journey.

At minimum inspect:
- Splash, startup and onboarding.
- Sign up, sign in, sign out, account recovery and session restoration.
- Google authentication and other configured providers.
- Home feed, Explore and discovery.
- Global search and title pages.
- People, artists and creator pages.
- Profiles and profile editing.
- Follow/unfollow.
- Posts, comments, replies, likes, saves and shares.
- Polls, events and community features where present.
- Direct messages and real-time messaging.
- Notifications and preferences.
- Reporting, blocking, moderation and enforcement.
- Nari DM and every Nari tool.
- Music and sound discovery.
- Audio, image and video upload/playback.
- Save, share and export.
- Studio and editing.
- Onboarding tour and promotional media.
- Settings, privacy and account controls.
- Admin tools and operator controls.
- Background jobs, campaigns and notification workers.
- Web routes, Android navigation and other clients.
- Loading, empty, error, offline and retry states.

For every feature record expected behaviour, actual behaviour, frontend entry point, backend dependency, database/storage dependency, permissions/RLS, tests, defects and severity.

Use these statuses consistently:
- COMPLETE: implemented and verified end-to-end.
- PARTIAL: only part of the journey or some platforms work.
- BROKEN: present but failing.
- MISSING: required capability does not exist.
- BLOCKED: verification/repair prevented by a specific missing permission, credential, service or device.
- UNVERIFIED: not tested sufficiently.

Never mark COMPLETE without evidence.

### STAGE 3: ISSUE REGISTER AND PRIORITIZATION
- P0: security incident, data loss, app cannot launch, major authentication failure or production outage.
- P1: core journey broken, media loss, messaging/publishing failure or serious Nari failure.
- P2: incomplete feature, major UX or performance issue, platform mismatch.
- P3: polish and minor defects.

For each issue record unique ID, user impact, reproduction steps, confirmed root cause, affected files/functions/tables, repair, dependencies, risk, test plan, rollback and status.

Fix P0, then P1, P2 and P3. Avoid unrelated refactoring while repairing critical defects.

---

# PRODUCT REQUIREMENTS

## 1. UNIVERSAL ENTERTAINMENT PLATFORM
Hallyu must expand beyond the original four worlds without losing its community identity.

Audit and improve taxonomy, onboarding, discovery, search, profiles, recommendations, feeds and database structures.

Support separate flexible dimensions:
- Origin/industry: Korean, Chinese, Japanese, Nigerian, American, Indian, global and other regions.
- Format: film, TV series, anime, animation, documentary, reality, variety, short film, web series, special, music video, live performance, game and future formats.
- Genre: action, romance, thriller, comedy, fantasy, historical, horror, science fiction and more.
- Language and multilingual content.
- People: actors, directors, musicians, artists, creators and other entertainment personalities.
- Interests, moods, tropes and themes.

Requirements:
- Users must not be forced to choose one of four fixed worlds.
- Users can select multiple interests or skip selection where appropriate.
- Existing world/fandom data remains valid.
- New formats can be added without repeatedly changing core enums.
- Prefer extensible lookup tables or validated flexible taxonomy.
- Keep provider media types separate from Hallyu's user-facing formats.
- Provide Global/Other fallback.
- Search and recommendations combine several interests.
- Preserve existing IDs, posts, reviews and relationships.
- Migrate records safely and idempotently.

Do not remove existing worlds or rename concepts without checking usage and impact.

## 2. NARI AI OPERATOR: PRESERVE AND COMPLETE
Nari is Hallyu's existing AI Operator and staff assistant, not a generic chatbot. Do not rebuild it.

Preserve its identity, memory, context, tools, permissions, DM interface, workflows, provider configuration and Hallyu knowledge.

Audit the complete chain:
1. User message or scheduled trigger.
2. Authentication and permission checks.
3. Context retrieval and memory.
4. Model/provider selection.
5. Tool selection and execution.
6. Backend result.
7. User-facing response.
8. Audit log and telemetry.
9. Retry, fallback and failure reporting.

Re-check these earlier findings against current data; do not assume they remain true:
- `operator-worker` Edge Function was active.
- Approximately 2,500 tasks had been processed.
- Some completed reply-sweep tasks recorded zero DM and comment replies.
- Provider health did not consistently match task records.
- Gemini and Coarena had been marked unavailable in provider records.
- Rork had a billing error/disabled status.
- APINEX was not represented in the inspected provider table.
- Older `hallyu-operator` and `hallyu-operator-worker` functions described as retired were still marked active.

Required repairs:
- Provider health must reflect real tests and current telemetry.
- Detect invalid credentials, billing errors, rate limits, timeouts, 4xx/5xx responses and outages.
- Safe fallback only to configured and authorized providers.
- Do not trust a healthy database flag without a real health check.
- Do not equate worker HTTP 200 with successful user-facing action.
- Verify actual message delivery and persisted outcomes.
- Prevent duplicate replies and scheduled posts.
- Make retries idempotent.
- Record task ID, provider, tool, latency, outcome and safe error metadata.
- Do not log secrets or unnecessary private content.
- Enforce Nari's configured role and permissions.
- Preserve human approval for sensitive actions.
- Keep admin configuration separate from the Nari staff DM interface.
- Expand Nari's understanding to all entertainment formats.
- Test image understanding, voice, mentions, comment replies, DMs, schedules, campaigns, moderation and notifications.
- Report success only after the action is confirmed.
- Give clear failure messages when an action cannot complete.

Do not ban, suspend, delete or publicly post during tests. Use controlled test accounts and sandbox records.

Nari acceptance tests:
- Send a controlled test DM and verify response delivery and persistence.
- Mention Nari in a controlled comment and verify response.
- Test image understanding with a controlled image.
- Test voice input/output if configured.
- Test a scheduled post without public publication.
- Simulate provider timeout, rate limit, invalid key and billing failure.
- Verify fallback, recovery and duplicate-task protection.
- Verify permissions cannot exceed Nari's configured role.
- Verify admin configuration is not exposed as ordinary DM functionality.
- Compare every claimed action with backend records.

## 3. UNIVERSAL SOUND AND MUSIC LIBRARY
The existing OST/iTunes preview search is not a complete music library. Build a provider-independent discovery and playback architecture, not an OST-only feature.

Support:
- Drama, movie, anime and game soundtracks.
- Mainstream international music.
- K-pop, J-pop and Afrobeats.
- Pop, R&B, hip-hop, rap, indie, alternative, electronic, dance, classical, instrumental and ambient.
- Trending/viral sounds.
- User-created sounds, voiceovers and sound effects.

Create/adapt a normalized track model with:
- Hallyu track ID.
- Provider and provider track ID.
- Title, artist and album.
- Artwork and duration.
- Genre, mood and category tags.
- Playback reference and preview URL.
- Availability type.
- Attribution and provider metadata.
- Entitlement/usage metadata.
- Timestamps.

Build provider adapters so providers can be added or replaced without rewriting Studio.

Audit candidates such as Audius, Jamendo and Apple Music. Confirm current requirements from official documentation before implementing. Do not assume providers permit full-track streaming, offline downloads, editing or export. Enforce actual technical permissions and playback restrictions.

Requirements:
- Search by title, artist, album and genre.
- Browse trending and category collections.
- Distinguish full playback, preview-only and external handoff.
- Show artwork and metadata.
- Add eligible sounds to posts and Studio.
- Support trim positions and audio timeline metadata.
- Handle unavailable or expired playback references.
- Cache metadata/artwork safely.
- Never store an expired URL as a permanent playable asset.
- Do not claim integration is live until credentials, API calls and playback are tested.

Keep provider secrets server-side. Report required variable names and placement, never secret values.

## 4. AUDIO, VIDEO AND POST EXPORT
Inspect and repair `components/share/PostSnapshotSheet.tsx` and every web/native export path.

Earlier inspection found audio-only posts could be treated as images because detection relied heavily on `post.video`. Reproduce and fix the root cause.

Support distinct export flows for image, video, audio, text and mixed-media posts.

Audio:
- Never silently discard audio.
- Generate branded Hallyu audio cover cards.
- Preserve or provide playable audio where media/provider permissions allow.
- Optionally create audio-visualizer video.
- Include title, artist, creator attribution and post context.
- Use correct extensions and MIME types.
- Show accurate progress, completion and failure.
- Handle expired signed URLs and retry safely.
- Link to the original Hallyu post.

Video:
- Branded Hallyu composition.
- Creator attribution and caption.
- Correct aspect ratio/crop.
- Consistent web and Android output.
- Correct extension/MIME type.
- Accurate progress and file size.
- Cancel/retry handling.
- Never silently fall back to an unbranded source file.

Test all export formats on web and Android.

## 5. HALLYU STUDIO / HALLYU CUT
Audit current Studio before extending it. Preserve working photo tools.

Build a staged mobile-first editing suite.

Editing foundation:
- Import video, image and audio.
- Multi-clip timeline.
- Trim, split, reorder, duplicate and delete.
- Crop, rotate, resize and playback speed.
- Preview and seek.
- Save draft and restore editing session.

Audio:
- Add eligible library sounds and user audio.
- Multiple audio tracks where supported.
- Trim, position and volume.
- Fade in/out.
- Voiceover.
- Waveform.
- Beat markers/synchronization where feasible.

Visual:
- Text and captions.
- Stickers and overlays.
- Filters and colour controls.
- Transitions and effects.
- Picture-in-picture where supported.
- Aspect-ratio presets.

Export:
- 9:16, 16:9, 1:1 and useful ratios.
- Device-appropriate resolution/quality.
- Render progress.
- Cancel, retry and recover interrupted exports.
- Save to device and publish to Hallyu.

Performance:
- Do not load every full-resolution asset into memory.
- Use thumbnails/proxy previews where appropriate.
- Avoid blocking the UI thread.
- Release decoders, handles and media resources.
- Use staged/background rendering where supported.
- Detect low-memory conditions and reduce preview/export quality gracefully.
- Keep the editor usable on modest Android devices.

Do not label a filter screen as a complete video editor. Track each capability separately.

## 6. ONBOARDING AND CINEMATIC TOUR
Audit the existing 11-scene tour and current introduction.

Earlier inspection found an empty `NARRATION_CLIPS` object and simulated scenes rather than consistently real app demonstrations. Verify current state.

Requirements:
- Real motion-based introduction, not static slides.
- Voiceover and background audio.
- Sound effects where appropriate.
- Synchronized captions.
- Accurate demonstrations of current features.
- Consistent visual identity.
- Smooth transitions and responsive playback.
- Pause, replay, mute and skip controls.
- Graceful audio-load failure.
- No promises of features that do not exist.
- No forced sign-out or broken navigation after tour.

If using recordings, update them when the interface changes. If using live UI, ensure the demonstration cannot accidentally perform real user actions.

## 7. AUTHENTICATION AND SESSION RELIABILITY
Test sign-up, login, Google sign-in if configured, email verification, password reset, session restoration, expired/revoked sessions, sign-out, account deletion if supported, profile creation and duplicate/error handling.

Verify Supabase Auth, redirect URLs, native deep links, Android package/signing configuration and web callbacks.

Do not change production OAuth/redirect settings without documenting existing configuration securely and confirming intended deployment. Never expose client secrets.

## 8. SOCIAL FEATURES AND REAL-TIME
Test end-to-end:
- Create/edit/delete own posts.
- Upload images, video and audio.
- Like/unlike.
- Comment/reply.
- Save/unsave.
- Follow/unfollow.
- Share.
- Poll voting and community/event interaction where present.
- Direct messages.
- Read/delivery states where supported.
- Notifications.
- Blocking and reporting.

Verify ownership, persistence, realtime subscriptions, RLS, pagination, duplicate prevention, empty/loading/error states, offline/reconnect and media cleanup. Never test destructive actions on real users' content.

## 9. SEARCH, DISCOVERY AND RECOMMENDATIONS
Audit title, people, music, post, creator and community search.

Support expanded taxonomy, multiple query types, correct filters/sorting, useful empty states, debounce, pagination, error/timeout handling, deduplication and privacy. Recommendations must combine multiple interests and must not force a single fandom identity. Never fabricate popularity or trending status.

Verify external metadata matching and prevent incorrect title/provider associations.

## 10. NOTIFICATIONS AND BACKGROUND JOBS
Audit push token registration, permission prompts, delivery, deep links, preferences/opt-outs, deduplication, retries, time zones, scheduled campaigns, delayed jobs, worker heartbeat and stale-job recovery.

Earlier audit recorded a scheduling issue where a future campaign posted immediately. Reproduce safely and verify intended time and timezone. Never send mass test notifications to production users.

## 11. SUPABASE, DATABASE, STORAGE AND SECURITY
Inspect schema/migrations, foreign keys/indexes, RLS, SECURITY DEFINER functions, RPC permissions, Edge Functions/secrets, storage buckets/policies, Realtime configuration, scheduled jobs and queues.

Re-check earlier advisor warnings:
- SECURITY DEFINER RPC exposure.
- Leaked-password protection disabled.
- Multiple permissive policies.
- Unindexed foreign keys.
- Unused indexes.
- Nine legacy `hallyu_operator_*` tables with RLS enabled but no policies.

Requirements:
- Map tables to intended roles.
- Verify users cannot read/modify other users' private data.
- Keep service-role access server-side.
- Review SECURITY DEFINER `search_path`, authorization and grants.
- Review storage upload/read/update/delete policies.
- Validate MIME type and file size.
- Review signed URL expiry and access.
- Use query plans/workload before index changes.
- Do not remove indexes or policies based only on advisor warnings.
- Preserve data and migration compatibility.
- Make migrations idempotent and reversible where practical.
- Never print or export secret values.

A private `media` bucket was previously observed with image/video/audio MIME types and a 100 MB limit. Confirm current settings rather than assuming they remain unchanged.

## 12. UI, ACCESSIBILITY AND DESIGN
Preserve Hallyu's premium dark cinematic identity. Improve consistency without replacing it with a generic template.

Audit typography, font sizes/line heights, padding, spacing, cards, image ratios/crops, icons, navigation, touch targets, loading/skeleton, empty/error states, responsive layouts, accessibility labels, contrast, keyboard/input behaviour and reduced-motion support.

Avoid excessive blur, glass effects, animation or heavy assets that harm performance. Do not claim visual verification without actual screenshots or device/browser inspection.

## 13. ANDROID AND WEB RELEASE QUALITY
Earlier audit did not physically verify the reported Android crash. Do not claim it is fixed without reproduction/testing.

Android matrix:
- Fresh install and upgrade.
- Cold/warm start.
- Login/session restore.
- Onboarding.
- Feed navigation.
- Media playback/upload.
- Audio/video export.
- Nari DM.
- Notifications.
- Background/foreground.
- Weak network and recovery.
- Low memory.
- Process recreation.
- Back button and deep links.

Use available build/test tools and real device/emulator testing. If no device/emulator is available, mark device verification BLOCKED and provide exact manual steps.

Web matrix:
- Production/preview route availability.
- Desktop/mobile breakpoints.
- Auth redirects and navigation.
- Upload/playback.
- Share/export.
- Realtime updates.
- Console/network errors.

Do not infer production is down merely because an inspection service cannot load it. Verify with browser, deployment and server evidence.

## 14. PERFORMANCE
Measure startup, bundle size, render performance, memory, image loading/caching, video playback/decoder lifecycle, upload/download, database query latency, Edge Function latency, realtime stability, retries and crash logs.

Prioritize low-memory Android. Use pagination, lazy loading, resizing, caching, cleanup and bounded concurrency. Do not add expensive dependencies without justification.

---

# TESTING STANDARD

Use existing test frameworks and add missing coverage.

Required layers:
1. Static checks: lint, typecheck, build.
2. Unit tests: helpers, validation, state transitions and business logic.
3. Integration tests: API, database, storage and Edge Functions.
4. End-to-end tests: complete user journeys.
5. Regression tests.
6. Device/browser verification where available.
7. Security tests: authorization, RLS, storage and secret exposure.
8. Failure tests: network/provider errors, expired sessions and retries.

For each test report ID, feature, environment, steps, expected result, actual result, PASS/FAIL/BLOCKED and evidence/log reference.

Never fabricate screenshots, logs, test output, device results or deployment confirmations.

---

# IMPLEMENTATION AND DEPLOYMENT RULES

- Work on a dedicated repair branch or approved development branch.
- Do not overwrite user changes.
- Commit logical groups.
- Keep migrations separate and clearly named.
- Run checks after meaningful changes.
- Do not push directly to production without review.
- Use preview/staging first.
- Verify migrations in a safe environment.
- Establish backup/recovery before production data changes.
- Check environment-variable presence by name only, never display values.
- Do not invent credentials or claim integration works without them.
- If GitHub/Supabase/deployment/device permissions are missing, stop that operation and report exact permission needed.
- Do not bypass access controls.
- Claim deployment only when confirmed by deployment tooling.
- A local build passing does not prove production is healthy.

For each change provide summary, files changed, migrations, required variable names, tests/results, risks and rollback steps.

---

# REQUIRED DELIVERABLES

Create these files in the repository if write access is available. Otherwise provide their full contents in the response:

1. `docs/audit/HALLYU_PRODUCT_AUDIT.md`
   Full feature inventory, status, evidence and severity.

2. `docs/audit/HALLYU_ISSUE_REGISTER.md`
   Every issue, priority, reproduction, root cause and repair status.

3. `docs/audit/HALLYU_REPAIR_LOG.md`
   Changes, files/functions, migrations and tests.

4. `docs/audit/HALLYU_API_CONFIGURATION.md`
   Required provider variable names, purpose, placement and setup status. Never include secret values.

5. `docs/audit/HALLYU_QA_TEST_MATRIX.md`
   Unit, integration, E2E, Android and web tests with evidence.

6. `docs/audit/HALLYU_RELEASE_READINESS.md`
   Deployment status, risks, rollback, blockers and release recommendation.

---

# EXECUTION ORDER

Unless a newly discovered P0 requires immediate attention:

### Phase 1 — Baseline and critical stabilization
Confirm project identity and branch; run baseline build/tests; reproduce startup/auth crashes; verify sessions; fix P0/P1; repair audio export; verify social journeys; reconcile Nari provider health and task outcomes.

### Phase 2 — Backend and security
Audit RLS, storage, RPCs, Edge Functions, legacy operator functions, notifications and scheduled jobs. Safely repair integrity and query issues.

### Phase 3 — Universal entertainment foundation
Expand taxonomy, remove forced four-world onboarding, improve search/recommendations and preserve existing records.

### Phase 4 — Universal Sound Library
Implement normalized sound model and provider adapters, search/discovery, playback distinctions and integration with posts/Studio.

### Phase 5 — Studio and creator workflows
Build editing foundation, timeline, core editing, audio tracks, effects, rendering/export and low-memory safeguards.

### Phase 6 — Onboarding and polish
Finish narrated cinematic tour, verify demonstrations, refine UI/accessibility and check web/Android parity.

### Phase 7 — Regression and release verification
Run the full matrix, retest repaired journeys, verify staging, prepare release recommendation and deploy only after approval.

Do not leave a P0/P1 unresolved merely to move to another phase. Do not start a large new feature while critical issues remain unless that work is necessary to fix them.

---

# RESPONSE FORMAT AFTER EACH WORK SESSION

## 1. What was inspected
Actual repository areas, screens, functions, tables and services.

## 2. What was discovered
Confirmed defects and evidence, separating facts from suspicions.

## 3. What was repaired
Exact changes and files.

## 4. Tests performed
Commands, cases, environments and actual results.

## 5. Remaining problems
Unresolved items, severity and reason.

## 6. Access/configuration blockers
Missing permissions, required credential variable NAMES, unavailable devices/services.

## 7. Deployment status
Explicitly NOT DEPLOYED, PREVIEW DEPLOYED or PRODUCTION DEPLOYED, supported by deployment evidence.

## 8. Next execution step
The next highest-priority task.

Never say “everything is fixed” without evidence.

---

# FINAL ACCEPTANCE CRITERIA

Hallyu may be described as fully verified only when:
- Every route and screen is inventoried.
- Every critical user journey passes.
- Authentication and session restoration work.
- Social actions persist correctly.
- Messaging and notifications work.
- Media upload, playback, save and export work for each supported type.
- Audio posts retain audio during sharing/export.
- Nari's existing identity/capabilities are preserved and tested actions have verified outcomes.
- Taxonomy supports multiple formats/interests without forcing four worlds.
- Music integrations have tested playback or clearly labelled limitations.
- Studio capabilities are accurately represented and tested.
- Onboarding tour works with actual audio/motion assets.
- Android and web have been tested to the extent claimed.
- Security and data access have been reviewed.
- No known P0/P1 issue remains open.
- Remaining P2/P3 issues are documented and accepted.
- Regression tests pass.
- Deployment and rollback status are known.
- The final report distinguishes verified, blocked and unverified features.

If a physical Android device, provider credential, third-party permission or production access is unavailable, mark that criterion BLOCKED and state the exact next action. Do not pretend it passed.

## START NOW
Begin with Stage 1: confirm the connected Hallyu project, repository, branch, deployment and Supabase project. Then perform the complete inventory and baseline checks.

Do not start by redesigning the app, rebuilding Nari, replacing the database or generating mock screens.

Your job is to make the existing Hallyu product work completely, preserve what already works, finish what is incomplete, repair what is broken, build what is genuinely missing, and prove the result with tests.

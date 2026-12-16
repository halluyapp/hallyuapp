# HALLYU AWARDS — MASTER IMPLEMENTATION PROMPT
## Permanent Multi-World Awards Architecture, Campaign Experience, Voting, Recognition & AI Operations

**Project:** Hallyu  
**Repository:** `halluyapp/hallyuapp`  
**Feature:** Hallyu Awards  
**Initial campaign deadline:** December 25, 2026 (Africa/Lagos time)  
**Budget constraint:** Zero-cost implementation. Prefer existing infrastructure and free capabilities.  
**Implementation phase:** Build the complete awards architecture and experiences only. Do not populate it with real dramas, movies, nominees, people, categories, votes, or winners yet.

---

# 1. ROLE AND MISSION

You are the senior product engineer, full-stack architect, UI/UX designer, database engineer, security engineer, and QA lead responsible for implementing **Hallyu Awards** inside the existing Hallyu application.

This is not a small K-drama voting page. It is a permanent, extensible, multi-world entertainment awards platform embedded in Hallyu.

Build the foundations, user experiences, administration tools, secure voting infrastructure, post-voting recognition experience, shareable campaign-card system, analytics, and integration points for Hallyu's existing AI Operator.

The existing Hallyu AI Operator is expected to assist with operational work such as preparing campaign materials, generating branded promotional artwork, managing approved content workflows, and using TMDB metadata. The implementation must expose secure, well-defined tools and permissions for the AI Operator. Do not build a second independent AI agent or a separate paid AI service.

**The product owner's goal is to approve the architecture and experience, not to manually populate every page or manage every campaign operation.** Make routine work manageable through the admin dashboard and the existing AI Operator, with human approval for sensitive actions.

Do not begin by coding blindly. First inspect the real repository and running application, then implement against the actual stack.

---

# 2. NON-NEGOTIABLE SCOPE BOUNDARY

## Build now

Build the complete reusable system:

- Awards identity and navigation entry.
- Cinematic public Awards homepage.
- Public program, category, nominee-detail, voting, results, winner, and archive page structures.
- Multi-world architecture and expandable entertainment taxonomy.
- Admin dashboard and role-based permissions.
- Campaign, edition, program, category, nominee, deadline, voting, result, and archive data structures.
- Secure account-required voting flow.
- Public live results and final-result states.
- Post-voting winner recognition and permanent Hall of Fame experience.
- Shareable campaign URLs and branded card-generation workflow.
- TMDB integration points for posters, actor/creator images, and metadata.
- Hallyu AI Operator integration points and controlled operational tools.
- Analytics and attribution for visitor-to-registration-to-vote conversion.
- Security, audit logs, accessibility, mobile performance, and testing.

## Do not populate now

**Do not add any real award nominees or entertainment titles in this implementation phase.**

Specifically:

- Do not add drama titles.
- Do not add movie titles.
- Do not add anime titles.
- Do not add BL titles.
- Do not add actors, actresses, directors, characters, or other people as nominees.
- Do not create real award categories with assumed nominees.
- Do not create fake vote totals, percentages, rankings, winners, or historical results.
- Do not invent campaign announcements or imply that an unpopulated category is already active.
- Do not scrape or bulk-import the entertainment catalog as part of this phase.
- Do not create placeholder content that looks like real awards data.

Build empty, functional, admin-configurable structures. Use clearly labelled design previews or neutral skeleton states only where needed to demonstrate the UI. Preview data must never be saved as real campaign data or mixed with production analytics.

The next project phase will separately plan the actual categories, nominee selection, catalog expansion, and campaign content.

---

# 3. FIRST: INSPECT THE EXISTING HALLYU APPLICATION

Before changing code, inspect:

1. Repository structure, framework, build scripts, package versions, and routing.
2. Existing navigation system, tabs, top bar, deep links, and responsive layouts.
3. Authentication provider and signup/login flows.
4. Current user identity model and role/permission system.
5. Actual production database/backend and current data access patterns.
6. Existing drama, movie, anime, person, and world/category models.
7. TMDB integration, image handling, caching, and image URL conventions.
8. Existing Hallyu AI Operator architecture, tool registry, permissions, and notification/reporting system.
9. Existing share utilities, canonical URL configuration, social metadata, and deployment domains.
10. Existing analytics/event infrastructure.
11. Existing design tokens, typography, components, animation utilities, and accessibility patterns.
12. Current automated tests, CI, deployment, and environment configuration.

Do not assume Supabase, Firebase, Lovable Cloud, Rork Cloud, or any other provider without verifying what the current application actually uses.

Do not replace working infrastructure merely to make the awards feature easier to implement.

Produce a concise internal implementation map before making changes. Identify the files and systems that will be reused, the new modules required, migration risks, and any existing defects that could affect the awards experience.

Preserve existing app functionality. Avoid broad unrelated refactors.

---

# 4. PRODUCT IDENTITY AND NAVIGATION

## 4.1 Hallyu Awards identity

Hallyu Awards must feel like a major entertainment event within Hallyu, not a generic settings page or ordinary feed screen.

Create a distinct visual identity under the Hallyu brand:

- Premium cinematic atmosphere.
- Midnight/near-black foundation.
- Electric/liquid blue as the primary Hallyu accent.
- Restrained metallic gold for awards, winner recognition, and special honours.
- Carefully controlled light, glow, depth, glass surfaces, and motion.
- Strong editorial typography and large cinematic artwork.
- No generic purple AI aesthetic.
- No excessive gold covering every surface.
- No cluttered dashboard-like public homepage.

The awards identity must work across K-Drama, C-Drama, Anime, Hollywood, Boys' Love, Japanese movies, and future worlds without looking tied to one country or medium.

Create reusable design tokens and components rather than styling every page independently.

## 4.2 Awards entry point

Integrate Hallyu Awards prominently into the existing application.

Inspect the current navigation and choose the best placement:

- A dedicated Awards tab if the navigation can support it without damaging the existing information architecture; or
- A prominent top-bar/navigation entry if that is the better fit.

Do not add a second competing navigation system.

The entry point should have a distinctive Awards identity and a subtle campaign/live-status indicator when a campaign is active. It must remain understandable and accessible.

## 4.3 Cinematic entrance

Create a strong first impression when a user enters Awards:

- A cinematic hero/intro composition.
- Hallyu Awards branding and edition identity.
- A clear explanation of what the awards are.
- A prominent route into the active campaign when one exists.
- Program navigation for Monthly Awards, Annual Awards, and Fans' Choice.
- A clear route to previous winners/Hall of Fame.
- Empty states when the architecture has not yet been populated.

Use motion to establish hierarchy, not to delay access. Provide reduced-motion support and a fast path to the actual content.

---

# 5. MULTI-WORLD ARCHITECTURE

This system must not be hardcoded around K-dramas.

The initial supported world taxonomy must be capable of representing:

1. K-Drama.
2. C-Drama.
3. Anime.
4. Hollywood.
5. Boys' Love (BL).
6. Japanese Movies.

The data model must also support additional countries, industries, formats, and genres later without requiring a database redesign.

Important distinctions:

- A world/industry is not the same thing as a genre.
- Boys' Love is a content classification/genre or collection dimension that may apply across multiple regions and formats. Do not make the data model assume that all BL content belongs to one country.
- Japanese movies must be representable independently of Japanese television dramas.
- Anime must not be forced into a live-action drama model.
- Hollywood should not be assumed to mean only movies; the system must support the relevant television/film formats.
- A title may have multiple valid classifications where the existing catalog model supports them.
- Categories and awards may be scoped globally, by world, by format, or by another configured scope.

Inspect the existing Hallyu catalog and world taxonomy. Design the awards to reuse canonical catalog entities where possible. Do not duplicate the same title or person every time they appear in a different award edition.

**Catalog expansion is not part of this implementation phase.** Build the taxonomy and integration compatibility, but do not import or create Japanese movie or BL title records now.

---

# 6. AWARDS PROGRAM ARCHITECTURE

Create a reusable edition/program/category model. It must support future years and configurable campaign schedules.

The platform must support these three program families:

## 6.1 Drama of the Month

Architecture must support:

- Twelve monthly editions per year.
- World-specific award sections.
- Configurable number of nominees per category.
- Monthly voting windows.
- Monthly results and winner announcements.
- Permanent monthly winner archives.
- Retrospective editions when an administrator intentionally configures them.

The previously discussed planning model was five nominees per world, but nominee limits must be configurable rather than hardcoded.

## 6.2 Annual Awards

Support annual awards scoped to individual worlds, for example:

- K-Drama of the Year.
- C-Drama of the Year.
- Anime of the Year.
- Hollywood Drama of the Year.
- Other supported worlds/formats when configured.

The architecture must support a separate global headline award where required. Do not confuse a world-specific annual award with the global Fans' Choice Drama of the Year.

## 6.3 Hallyu Fans' Choice Awards

This is an administrator-configured program.

The architecture must support:

- Admin-created categories.
- Admin-selected nominees.
- Configurable world/format scope.
- Configurable nominee limits.
- Configurable eligibility and voting rules.
- Configurable voting dates.
- Optional category descriptions and editorial context.
- Category-specific results and winner recognition.

A special global **Fans' Choice — Drama of the Year** category must support exactly four finalists when configured for that format. It is distinct from the individual world-specific annual awards.

Other possible category families may include performances, supporting performances, villains, characters, technical achievements, music, romance, chemistry, action, comedy, storytelling, audience favourites, and playful/controversial categories. Do not prepopulate these as real categories in this phase. Build the category-management system so the Hallyu team can decide the actual list later.

For performance categories, support appropriate distinctions between live-action acting and anime voice performances. Do not force incomparable formats into the same category unless administrators deliberately configure a cross-world category.

---

# 7. CAMPAIGN TIMELINE AND DEADLINE MANAGEMENT

The current campaign is intended to begin as soon as the feature is built, tested, and deployed.

**December 25, 2026 is the campaign closing deadline, not the launch date.**

Use Africa/Lagos (WAT) for campaign display and scheduling.

Requirements:

- The campaign can open immediately when the authorized administrator activates it after deployment.
- Initial configured closing deadline: December 25, 2026, at the time selected by the administrator.
- Do not invent a launch delay or a December 28 closing date.
- The exact opening timestamp and closing time must be configurable.
- Different programs or categories may have different voting windows.
- Display an accurate countdown where appropriate.
- Admins can extend a deadline from the dashboard.
- An extension must update the countdown and public campaign status.
- Record the previous deadline, new deadline, administrator, timestamp, and optional reason in the audit log.
- Support announcement/notification workflows when deadlines change.
- Do not silently reopen a closed campaign.
- Do not allow a finalized and published result to be altered through an ordinary deadline edit.
- Handle timezone conversion consistently, including storage in UTC and display in Africa/Lagos.

The system must distinguish draft, scheduled, open, closing soon, closed, results under verification, results published, and archived states.

---

# 8. PUBLIC USER EXPERIENCE

Build a complete public-facing awards experience, even though the content will initially be empty.

## 8.1 Awards homepage

Include:

- Cinematic hero and Hallyu Awards identity.
- Current edition/year.
- Campaign status and countdown when applicable.
- Clear navigation to each awards program.
- Featured program sections.
- A place for featured nominees when content is later added.
- A place for live leaders/results when results are visible.
- Recently announced winners when available.
- Hall of Fame entry point.
- Clear empty states before campaign content is configured.

Do not show empty fake leaderboards or invented featured titles.

## 8.2 Program pages

Create reusable program pages for:

- Drama of the Month.
- Annual Awards.
- Fans' Choice.

Support world filters, month/edition selectors, category navigation, status labels, and responsive layouts.

## 8.3 Category pages

A category page should be capable of showing:

- Category title and description.
- World/format scope.
- Campaign status.
- Voting deadline/countdown.
- Nominee grid/list.
- Nominee posters and details.
- Vote controls.
- Live results if enabled.
- Share action.
- Relevant campaign rules.

If no nominees have been configured, show an intentional empty state. Do not insert demo titles into production.

## 8.4 Nominee detail pages

Build a reusable detail template capable of displaying:

- Title/person/character name as appropriate.
- TMDB poster or profile image where available.
- Relevant metadata.
- World, format, and category.
- Editorial nomination description/rationale if supplied by admins.
- Current voting position and status where permitted.
- Vote action.
- Share action.

Do not assume every nominee is a drama. The system must support a title, person, character, production, soundtrack, or other awardable entity according to category type.

## 8.5 Mobile-first experience

Hallyu is primarily used on mobile. Design for narrow Android screens first, then scale to tablet and desktop.

Keep controls large enough to tap, layouts readable, and voting straightforward. Avoid unnecessarily heavy page transitions and oversized image downloads.

---

# 9. AUTHENTICATION AND VOTING

## 9.1 Account requirement

Public browsing is allowed without an account.

**A valid authenticated Hallyu account is mandatory to vote. Anonymous voting is not allowed.**

If a logged-out visitor presses Vote:

1. Preserve the exact campaign, program, category, nominee/selection context, and intended action.
2. Show the existing Hallyu signup/login flow.
3. After successful authentication, return the user to the exact intended ballot/category.
4. Complete the intended flow without making the user search for the category again.
5. If the campaign has closed while the user was authenticating, explain that voting is closed and show the current results state.

Do not create a separate Awards authentication system.

## 9.2 Voting rules

- One valid vote per member per category, unless a category has an explicitly configured alternative rule.
- A member may vote in multiple categories.
- Members are not forced to vote in every category.
- Vote editing may be enabled or disabled per category until its deadline.
- Enforce all rules on the server/backend, not only in the client.
- Prevent duplicate submissions and race conditions.
- Use transaction-safe vote submission.
- Use unique constraints or equivalent backend enforcement.
- Validate campaign state and deadline at the moment of submission.
- Protect against replay, abuse, automated spam, and unauthorized vote manipulation.
- Do not expose direct client permission to edit raw vote totals.
- Maintain an auditable correction process for legitimate administrative corrections.

If a category later requires an eligibility confirmation, make it configurable. Do not introduce a burdensome watch-verification requirement by default.

## 9.3 Vote confirmation

After a successful vote:

- Show a clear success state.
- Confirm the category and selected nominee.
- Explain whether the vote can still be changed.
- Offer a share action encouraging the member to campaign for their preferred nominee.
- Update the visible results when appropriate.
- Avoid implying that a vote succeeded until the backend confirms it.

## 9.4 Live standings

The product owner wants users to see how voting is going.

Support public live standings while voting is open when the category is configured for visible results.

Display, where enabled:

- Total valid votes.
- Nominee vote counts.
- Percentages.
- Current position/rank.
- Last-updated timestamp.
- Voting countdown/deadline.

Use a sensible refresh strategy and avoid excessive polling. Results must be calculated from valid backend vote records or a trusted aggregate, not client-controlled counters.

Clearly distinguish live provisional standings from verified final results.

## 9.5 Closing and verification

When voting closes:

- Reject new votes server-side.
- Preserve the final eligible vote set.
- Mark the category as closed/results pending verification.
- Allow authorized admins to review totals, anomalies, ties, and audit records.
- Support a documented tie-handling rule configurable by program/category.
- Do not publish winners automatically before the required verification/approval.
- Once approved, freeze and publish the official result.
- Record publication and any later correction in the audit log.

---

# 10. WHAT USERS SEE AFTER VOTING ENDS

This is a core part of the product, not an afterthought.

The Awards experience must transform from an active voting campaign into a results and recognition experience.

## 10.1 Campaign closed state

When a user visits a category after voting ends but before results are verified:

- Show a clear “Voting has closed” state.
- Show the closing date/time.
- Explain that results are being verified.
- Do not show an unverified winner as official.
- Where configured, retain the final provisional standings with a “Pending verification” label.
- Keep the category page accessible and shareable.

## 10.2 Official results reveal

After an administrator verifies and publishes the results:

- Transform the category page into an official results page.
- Give the winner a prominent cinematic reveal.
- Display the winner's official title/name and artwork.
- Show the award name, edition, world/category, and winner designation.
- Show verified vote total and percentage if the program chooses to publish them.
- Show the final ranking/other nominees where configured.
- Include the official publication date.
- Provide a shareable winner card and a direct category link.
- Preserve the page permanently in the archive.

The winner must be clearly distinguished from nominees and runners-up. Do not use the same visual treatment for every position.

## 10.3 Winner recognition

Winning must mean more than changing a text label to “Winner”.

Create a reusable recognition system that can award a special Hallyu recognition to the winning title/person/character/entity.

Possible recognition treatments:

- Official Hallyu Awards winner emblem/badge.
- A special “Hallyu Awards Winner” mark associated with the winning entity and edition.
- A winner ribbon or seal on the official category result page.
- A winner highlight on the relevant title/person detail page when the canonical entity exists and the integration is approved.
- A special winner section in the Awards Hall of Fame.
- A downloadable official recognition graphic.
- A shareable recognition URL that remains valid after the campaign.
- Optional profile/app recognition for a Hallyu member only if a future category recognizes a member. Do not confuse entertainment nominees with Hallyu user accounts.

Recognition metadata must be structured and permanent, not just baked into one image. Store the award, edition, category, winner entity, publication status, and canonical references so the app can reuse it.

Do not alter a drama's original poster to falsely imply an award from an external organization. The recognition must visibly be a Hallyu award.

## 10.4 Runners-up and nominees

Support optional recognition for:

- Winner.
- First runner-up.
- Second runner-up.
- Other official nominees.

The admin must control which positions are publicly displayed and which recognition labels are used.

Do not invent runner-up positions when the result configuration does not support them.

## 10.5 Hall of Fame

Create a permanent Awards Hall of Fame.

It should organize historical records by:

- Year/edition.
- Program.
- Month.
- World/format.
- Category.
- Winner.
- Nominees and placements where published.

Users should be able to browse previous winners after the campaign has ended. A new edition must not erase or overwrite older editions.

The Hall of Fame must be able to grow year after year without a redesign.

---

# 11. SHAREABLE CAMPAIGN LINKS AND BRANDED CARDS

The sharing system is a major marketing feature.

## 11.1 Shareable URLs

Support stable, public, canonical URLs for:

- Awards homepage.
- Edition/year.
- Program.
- Monthly edition/world.
- Category.
- Nominee.
- Live results.
- Official winner result.
- Hall of Fame entry.

A shared link must open the exact relevant page, including when the recipient is logged out or does not have the app installed.

If voting requires authentication, the recipient should still be able to view the campaign first and then enter the signup/login flow when they press Vote.

Do not send every shared link to the app homepage.

## 11.2 Branded image/card system

Build a reusable card-generation workflow for:

1. Awards campaign announcement.
2. Program announcement.
3. Category voting announcement.
4. Nominee announcement.
5. Live voting update/leaderboard.
6. Official winner announcement.
7. Special winner recognition.

Each card must use Hallyu Awards branding and the correct edition/category context.

A card may contain:

- Hallyu Awards logo/identity.
- Edition/year.
- Award/program/category.
- Nominee or winner title/name.
- TMDB poster/profile image when applicable and available.
- Winner seal or nominee label.
- Verified vote total/percentage only when approved for public display.
- Campaign deadline or result date where relevant.
- Short canonical URL and/or QR code.
- A layout that remains readable when shared through messaging apps.

The share image must not be a screenshot of the app UI. Generate a deliberate, well-designed social graphic in appropriate aspect ratios (for example, portrait social poster and square card).

## 11.3 AI-assisted poster creation

Use Hallyu's existing AI Operator to assist with generating campaign copy and branded visual assets.

Build secure integration points so the AI Operator can:

- Request a card for a specific campaign/category/nominee/result.
- Receive only approved, structured campaign data.
- Use approved TMDB artwork references.
- Apply the official Hallyu Awards design templates.
- Generate a preview.
- Submit the preview for approval where required.
- Publish or share only when the required human/admin approval has been granted.
- Return the generated asset URL and associated campaign link.
- Report success or failure through the existing Operator workflow.

Do not build a second AI agent.
Do not hardcode model names or paid provider dependencies.
Do not assume the AI can bypass role permissions.
Do not let AI invent vote totals, nominees, winners, or award claims.
All result-related graphics must use verified published result data.

Where possible, use existing frontend/server rendering or free capabilities. Avoid introducing a paid image-rendering service.

## 11.4 Social previews

Implement correct:

- Open Graph metadata.
- Social preview title and description.
- Social preview image.
- Canonical URL.
- Appropriate metadata for nominee, category, campaign, and winner pages.

Test link previews on common messaging/social platforms where practical.

---

# 12. TMDB INTEGRATION

Hallyu already uses TMDB and TMDB has posters and people images that can support the Awards experience.

Inspect and reuse the existing TMDB integration.

Build reusable support for:

- Movie/TV/anime title posters and backdrops where available.
- Actor and actress profile images.
- Other people images where supported by TMDB.
- Canonical TMDB IDs and media types.
- Title and person metadata needed for award presentation.
- Image sizing and responsive delivery.
- Caching and fallback behavior.
- Missing-image handling.

Important rules:

- Do not duplicate TMDB entities into a second unrelated catalogue.
- Preserve the distinction between TV, movie, animation, and person records.
- A nominee may be a title, person, character, production, soundtrack, or other configured entity.
- Do not assume every awardable entity has a TMDB image.
- Use graceful branded fallbacks when TMDB artwork is missing.
- Respect TMDB attribution and applicable image/API terms.
- Do not bulk-populate nominees from TMDB in this phase.
- Do not create Japanese movie or BL records now. Make the architecture compatible with their future catalog expansion.

The card renderer must be able to use the appropriate poster/profile image based on nominee type.

---

# 13. ADMIN DASHBOARD

Build an Awards administration area separate from the public Awards experience and separate from the Hallyu AI Operator's DM interface.

The dashboard should include the following modules.

## 13.1 Overview

- Active editions and campaigns.
- Campaign status.
- Total valid votes.
- Visitor and registration conversion summary.
- Active categories.
- Pending result verification.
- Recent admin/AI actions.
- Upcoming deadlines.

Use real data only. Show useful empty states before configuration.

## 13.2 Editions

- Create edition/year.
- Edit edition metadata.
- Duplicate configuration from a previous edition.
- Activate/deactivate.
- Archive.
- Preserve historical records.

## 13.3 Programs and categories

- Create/edit programs.
- Create/edit categories.
- Configure world/format scope.
- Configure category type and eligible entity type.
- Configure nominee limits.
- Configure voting rules.
- Configure result visibility.
- Configure deadlines.
- Configure tie-handling behavior.
- Enable/disable share-card types.
- Save drafts before publication.

## 13.4 Nominee management

Build the management interface, but leave it empty in this phase.

Future capabilities must include:

- Search/select canonical TMDB entities.
- Add title/person/character/other supported nominee types.
- Import available metadata and artwork.
- Edit editorial descriptions.
- Reorder nominees.
- Remove or archive nominees with audit history.
- Detect duplicates using canonical external IDs.
- Preview how nominees appear publicly and on social cards.

Do not add any actual nominees now.

## 13.5 Voting controls

- Open/close campaigns.
- Set opening and closing timestamps.
- Extend deadlines.
- Configure live result visibility.
- Configure vote editing.
- Review vote totals and suspicious activity.
- Inspect audit history.
- Freeze voting at deadline.
- Manage tie review.
- Start result verification.

## 13.6 Results and publication

- Review calculated results.
- Inspect valid vote totals and audit information.
- Resolve ties according to configured rules.
- Preview the winner reveal.
- Preview recognition badges/cards.
- Approve and publish official winners.
- Correct published results only through a controlled, audited correction process.

## 13.7 Share Studio

- Select campaign/program/category/nominee/result.
- Select approved card template.
- Preview portrait and square variants.
- Generate artwork through the approved rendering/AI workflow.
- Add canonical campaign URL and QR code.
- Download/share.
- Track asset generation status.
- Keep a record of generated assets.

## 13.8 Hall of Fame management

- Review published historical results.
- Manage archive presentation.
- Feature selected winners.
- Correct archive metadata through audited actions.

## 13.9 Announcements and notifications

- Prepare campaign announcements.
- Prepare deadline reminders.
- Prepare deadline-extension notices.
- Prepare result-reveal announcements.
- Prepare winner announcements.
- Preview before sending.
- Use existing Hallyu notification infrastructure.
- Respect notification preferences and avoid duplicate sends.

## 13.10 Audit logs and permissions

- Role-based access.
- Explicit permissions for campaign editing, nominee management, voting controls, result verification, result publication, announcements, and AI approval.
- Log sensitive actions.
- Do not expose administrative controls to ordinary users.
- Do not treat possession of a client-side flag as authorization.

---

# 14. HALLYU AI OPERATOR INTEGRATION

The existing Hallyu AI Operator is the operational assistant for this system.

Do not create a separate chatbot or replace the current Operator architecture.

Inspect how the existing Operator receives tasks, invokes tools, reports actions, handles permissions, and sends notifications.

Expose narrowly scoped Awards tools/actions for tasks such as:

- Read awards configuration and campaign status.
- Read approved categories and nominee data.
- Retrieve TMDB metadata for an admin-selected entity.
- Prepare campaign announcement drafts.
- Prepare category/nominee/winner card requests.
- Generate approved card previews.
- Summarize voting analytics.
- Identify deadlines approaching.
- Draft deadline-extension announcements.
- Prepare winner-reveal copy from verified results.
- Report completed or failed tasks.

Safety and control:

- AI cannot create fake nominees or results.
- AI cannot cast votes.
- AI cannot alter vote records or totals.
- AI cannot publish official winners without required approval.
- AI cannot extend deadlines or open/close voting unless explicitly granted the relevant permission and the action is audited.
- AI cannot send mass notifications without approval where the existing notification policy requires it.
- AI actions must be attributable in audit logs.
- The Operator must report what it actually did, not claim success after a failed tool call.
- Use the existing model/provider configuration; do not hardcode a paid provider.

The goal is to reduce repetitive manual work while keeping the product owner/admin in control of consequential decisions.

---

# 15. ANALYTICS AND USER ACQUISITION

Awards is also a marketing and user-acquisition engine.

Track privacy-conscious first-party events using existing analytics infrastructure where possible.

Events should include:

- Awards homepage visit.
- Program/category page visit.
- Nominee detail visit.
- Vote button click.
- Authentication gate shown.
- Signup started from Awards.
- Signup completed from Awards.
- Login completed from Awards.
- Successful first vote.
- Successful subsequent vote.
- Returning voter.
- Share action.
- Shared link opened.
- Referrer/source where available.
- Winner page visit.
- Winner card generated/shared.

Measure:

- Unique Awards visitors.
- Category and nominee interest.
- Vote-button-to-auth-gate conversion.
- Awards-attributed registrations.
- Registration-to-first-vote conversion.
- Returning voters.
- Shares and referred visits.
- Campaign performance by source where available.

A core conversion measure is:

`Awards-attributed registrations / unique Awards visitors × 100`

Use reasonable deduplication and avoid invasive tracking. Do not store unnecessary personal information or expose individual voter identities publicly.

---

# 16. DATA MODEL AND BACKEND DESIGN

Inspect the actual backend before choosing implementation details.

Create normalized, future-proof structures equivalent to the following where they do not already exist:

- `award_editions`
- `award_programs`
- `award_categories`
- `award_nominees`
- `award_votes`
- `award_results`
- `award_deadlines` or equivalent deadline configuration
- `award_announcements`
- `award_share_assets`
- `award_audit_logs`
- `award_analytics_events` or integration with existing event tracking
- `award_recognitions` or an equivalent structured recognition record

Reuse existing world/taxonomy tables and canonical title/person entities where appropriate. Do not duplicate existing user, auth, title, person, or media records.

The relationship model should support:

- Edition → programs → categories → nominees.
- Category → votes and results.
- Winner result → structured recognition.
- Campaign/category → share assets and announcements.
- User → authenticated vote records.
- Admin/AI actor → audit log entries.

Backend requirements:

- Foreign keys and appropriate delete/archive behavior.
- Unique constraints for voting rules.
- Indexes for common campaign/category/result queries.
- Server-side validation.
- Transaction-safe vote submission.
- Secure role enforcement.
- Row-level security or equivalent authorization where supported.
- No client ability to modify vote totals.
- Safe handling of concurrent votes and deadline transitions.
- Idempotent migrations.
- A rollback/recovery plan.
- No duplicate authentication system.
- No duplicate entertainment catalogue.
- No hardcoded single-year architecture.

Store timestamps consistently and display campaign times in Africa/Lagos.

Vote totals should be derived from valid vote records or trusted server-maintained aggregates. If aggregates are used, ensure they cannot drift silently and can be reconciled against source votes.

---

# 17. SHARE DOMAIN AND DEEP-LINK CORRECTION

Hallyu has an existing issue where some share links may still use a GitHub Pages URL instead of the production Vercel domain.

Treat this as a separate but important prerequisite for Awards sharing.

Inspect:

- Environment variables.
- Existing canonical URL configuration.
- Share helper functions.
- Hardcoded production URLs.
- Auth redirect URLs.
- Social sharing components.
- QR-code generation.
- Open Graph/canonical metadata.
- Deep-link and app-link configuration.
- Notification links.

Establish one central canonical production-domain configuration based on the actual deployed Vercel domain discovered from the project/deployment configuration. Do not invent the domain.

Update application-generated public links to use the correct canonical domain. Do not blindly replace GitHub URLs that are legitimately used for source code, static assets, or repository references.

Test old links and redirects where possible.

Awards share links must use this central configuration.

---

# 18. VISUAL AND PERFORMANCE REQUIREMENTS

The visual quality must be premium, cinematic, and consistent with Hallyu.

Use:

- Dark midnight surfaces.
- Electric blue accents and restrained blue glow.
- Metallic gold reserved for official award recognition.
- High-quality typography.
- Poster-led editorial layouts.
- Subtle glass treatments.
- Clear visual hierarchy.
- Distinct winner/nominee/live/closed states.
- Consistent responsive components.

Avoid:

- Generic admin-template appearance on public pages.
- Purple AI gradients.
- Excessive glow and blur.
- Constant animations.
- Unnecessary 3D scenes.
- Huge image payloads.
- Fake statistics.
- Placeholder nominee content.
- Confusing navigation.
- Overloaded mobile layouts.

Performance:

- Optimize and lazy-load TMDB artwork.
- Use responsive image sizes.
- Avoid loading every poster at once.
- Cache metadata and images appropriately.
- Avoid expensive animation on low-end devices.
- Respect reduced-motion settings.
- Preserve scroll performance.
- Keep initial Awards page load fast.
- Test on a low-memory Android device or an equivalent constrained profile.

The current user base includes lower-end Android hardware. Do not design only for flagship phones.

---

# 19. ACCESSIBILITY AND PRODUCT QUALITY

- Semantic headings and navigation.
- Sufficient contrast.
- Accessible labels for controls.
- Keyboard support on web.
- Screen-reader-friendly voting states.
- Clear confirmation and error messages.
- No color-only status communication.
- Reduced-motion support.
- Robust empty, loading, error, offline, closed, pending-verification, and published-result states.
- Prevent accidental double voting and misleading success messages.

---

# 20. REQUIRED TESTING

Do not call the feature complete because the pages render.

Test the full lifecycle using isolated test fixtures that cannot be confused with real campaign data.

## Public experience

- Awards entry point appears in the correct navigation location.
- Awards homepage loads with no nominees configured.
- Program/category pages show proper empty states.
- Responsive layouts work on mobile and desktop.
- Deep links open the intended page.

## Authentication and voting

- Logged-out user can browse.
- Logged-out user pressing Vote sees the existing auth flow.
- Intended category/ballot is preserved through signup/login.
- Successful auth returns to the intended ballot.
- Closed campaign rejects voting.
- Duplicate vote attempts are rejected.
- Vote editing follows configured rules.
- Concurrent submissions do not create duplicate votes.
- Public standings match trusted backend totals.

## Campaign lifecycle

- Draft → scheduled/open → closing soon → closed.
- Deadline extension updates countdown and audit history.
- Closed voting cannot accept late votes.
- Results remain pending until verification.
- Approved results publish correctly.
- Published winners cannot be silently changed.
- Archive retains old editions.

## Recognition and sharing

- Winner recognition is stored structurally.
- Winner reveal displays the correct entity and award.
- Share cards use the correct artwork and campaign data.
- QR code and URL lead to the correct page.
- Social metadata is correct.
- Winner cards never use unverified totals.
- Missing TMDB images use a designed fallback.

## Administration and AI

- Unauthorized users cannot access admin actions.
- Each role can perform only permitted actions.
- AI tools respect the same permission model.
- AI cannot fabricate or publish official results.
- Failed AI actions are reported as failures.
- Sensitive actions appear in audit logs.

## Security

- Backend vote validation.
- Authorization/RLS.
- Injection and input validation.
- Rate limiting/abuse protection where supported.
- No exposed secrets.
- No client-side authority over results.
- No public exposure of voter identities.

## Performance

- Test narrow mobile screens.
- Test constrained memory/CPU profile.
- Check image loading and scroll performance.
- Check reduced-motion behavior.
- Check slow network and failed image states.

---

# 21. IMPLEMENTATION ORDER

Work in controlled stages. Do not attempt a risky all-at-once rewrite.

### Stage 1 — Discovery and architecture
- Inspect the repository and production architecture.
- Map navigation, auth, database, catalog, TMDB, AI Operator, sharing, and deployment.
- Identify existing components and systems to reuse.
- Report material risks before destructive changes.

### Stage 2 — Foundation
- Add Awards route/navigation entry.
- Establish design tokens and shared Awards layout.
- Create edition/program/category architecture.
- Implement migrations and backend authorization.

### Stage 3 — Public experience
- Build cinematic Awards homepage.
- Build program/category/detail page templates.
- Build empty states and responsive navigation.
- Add public shareable routes.

### Stage 4 — Voting lifecycle
- Implement auth-preserving vote flow.
- Implement secure vote submission.
- Implement live standings.
- Implement closing, verification, and publication states.

### Stage 5 — Recognition and archive
- Implement winner reveal.
- Implement structured Hallyu recognition.
- Implement Hall of Fame and permanent historical records.

### Stage 6 — Admin and AI operations
- Build admin dashboard.
- Add role-based permissions and audit logs.
- Integrate the existing AI Operator through scoped tools.
- Add approval workflows.

### Stage 7 — Share Studio and analytics
- Implement branded share-card templates and rendering.
- Add QR/canonical campaign links.
- Add TMDB artwork integration.
- Add campaign attribution and conversion analytics.

### Stage 8 — QA and deployment
- Run all lifecycle, security, performance, and responsive tests.
- Verify production-domain links.
- Verify migrations and rollback.
- Deploy without disrupting existing Hallyu functionality.

---

# 22. ACCEPTANCE CRITERIA

The architecture is ready for the next phase only when:

1. Hallyu Awards is accessible through a deliberate, prominent navigation entry.
2. The public Awards experience has a distinct cinematic identity.
3. The architecture supports all initial worlds and future expansion.
4. Monthly, annual, and Fans' Choice program structures exist.
5. No real nominees or entertainment titles have been added.
6. Public visitors can browse without an account.
7. Voting requires a Hallyu account.
8. Signup/login returns users to their intended ballot.
9. Vote rules are enforced by the backend.
10. Live standings work where enabled.
11. Campaigns can close and enter verification.
12. Admins can extend deadlines with an audit record.
13. Official results can be reviewed and published.
14. Winners receive structured Hallyu recognition.
15. Winner pages and Hall of Fame records persist after voting ends.
16. Shareable URLs open the correct public page.
17. Share cards can be generated using approved templates and TMDB artwork.
18. The existing AI Operator can assist through controlled, auditable tools.
19. Analytics can measure Awards-driven registration and voting conversion.
20. The implementation respects the zero-budget constraint and reuses existing infrastructure.
21. Existing Hallyu features remain functional.
22. The system passes the required mobile, security, and lifecycle tests.

---

# 23. FINAL INSTRUCTIONS

Do not turn this into a K-drama-only feature.

Do not populate nominees yet.

Do not invent award categories, titles, actors, vote counts, winners, or historical data.

Do not build a separate app or duplicate Hallyu authentication.

Do not introduce paid services when existing or free infrastructure can perform the task.

Do not replace the existing AI Operator. Integrate with it.

Do not treat voting as the end of the experience. The post-voting winner reveal, special Hallyu recognition, shareable winner cards, and permanent Hall of Fame are essential parts of the product.

Do not make the product owner manually perform routine content-generation work that can safely be handled by the existing AI Operator. Provide controlled tools, previews, approvals, and clear action reports.

**Build the complete reusable Hallyu Awards architecture first. Leave the actual awards content empty. The next phase will be the deliberate planning and selection of nominees and categories.**

At completion, provide:

- A summary of the architecture implemented.
- Files/modules created or modified.
- Database migrations and security policies.
- Admin permissions and AI Operator tools added.
- Routes and navigation changes.
- Tests run and their results.
- Known limitations and unresolved decisions.
- Confirmation that no real nominees or award entries were populated.
- Confirmation that the campaign deadline is configured for December 25, 2026, in Africa/Lagos time, with opening controlled by deployment/admin activation.

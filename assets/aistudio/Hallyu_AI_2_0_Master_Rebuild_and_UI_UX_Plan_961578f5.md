# Hallyu AI 2.0 --- Master Rebuild & UI/UX Implementation Brief

**Document type:** Product, architecture, stabilization, and
implementation prompt\
**Project:** Hallyu\
**Scope:** Hallyu AI Chat + Hallyu AI Operator + Operator Command
Centre\
**Status:** Approved planning direction; implementation must begin only
after discovery, backup, and a reviewed execution plan.

------------------------------------------------------------------------

# 1. Mission

Rebuild Hallyu's AI experience as a dependable, expandable operational
intelligence system for the Hallyu platform.

This is not a request to reskin the existing chatbot or add more buttons
to the existing Operator page. Treat the current AI chatbot
implementation and AI Operator page as legacy implementations to be
assessed, backed up, and replaced where appropriate.

The finished system must have:

1.  **Hallyu AI Chat** --- the conversational interface for users and
    administrators.
2.  **Hallyu AI Operator** --- the operational workspace for delegating
    and monitoring work.
3.  **Operator Command Centre** --- the management and configuration
    interface.
4.  **One shared intelligence foundation** --- orchestration, providers,
    memory, tools, tasks, permissions, execution, verification, and
    audit.
5.  **A modular capability architecture** --- new models, tools,
    departments, and workflows can be added without rewriting the core.

The AI must not merely claim to perform actions. It must execute them
through authorized tools, verify the outcome, and report honestly.

# 2. Non-negotiable project rules

-   Do not begin by coding. First inspect the repository, database,
    deployed functions, integrations, existing AI flows, and current
    production dependencies.
-   Produce a discovery report and migration/decommission plan before
    destructive changes.
-   Back up existing AI-related code, configuration, database records,
    prompts, and operational data before replacement.
-   Do not delete or rewrite unrelated Hallyu social-app functionality.
-   Do not assume old database tables, Edge Functions, scheduled jobs,
    or storage policies are unused.
-   Do not make broad production database changes based on naming
    assumptions.
-   Do not expose provider API keys to the client.
-   Do not use model-generated arbitrary SQL as an execution mechanism.
-   Do not rely on frontend visibility or hidden buttons for
    authorization. Enforce permissions server-side.
-   Do not fabricate task completion, analytics, citations, tool
    results, or provider capabilities.
-   Do not silently swallow backend errors and replace them with empty
    arrays or success-shaped responses.
-   Do not introduce mock data into production screens. Clearly label
    fixtures used in development.
-   Do not force users to sign out or break existing
    authentication/session behavior during the rebuild.
-   Do not add expensive infrastructure or paid services without
    identifying the cost and asking for approval.
-   Preserve the existing Hallyu product identity and integrations that
    are still useful.
-   Make changes in small, reviewable, reversible stages with tests and
    deployment gates.

# 3. Product definition

Hallyu AI is the intelligence system. The Chat interface is how people
converse with it. The Operator is how work is delegated and observed.
The Command Centre is where authorized administrators configure and
supervise it.

The system should feel like a capable digital staff member operating
within explicit boundaries, not a generic chatbot pretending to be an
administrator.

## 3.1 Primary user experiences

### A. Hallyu AI Chat

A polished conversational experience with:

-   Natural text conversations.
-   Streaming responses.
-   Conversation history and search.
-   Model/provider selection where permitted.
-   Voice input and voice output where configured.
-   Image and document attachments where supported.
-   Source citations and research cards.
-   Structured plans and task cards.
-   Progress updates for long-running work.
-   Approval cards for actions that require approval.
-   Clear error, retry, and cancellation states.
-   Context-aware conversation continuity.
-   Transparent indication when a response is based on a tool, external
    source, or model knowledge.

The chat should remain useful for ordinary questions. It must not turn
every conversation into a complicated workflow.

### B. Hallyu AI Operator

An operational workspace for authorized users to delegate work, inspect
plans, follow task execution, review outputs, and manage ongoing
operations.

The Operator must support:

-   Natural-language task requests.
-   Task interpretation and clarification when genuinely necessary.
-   Structured execution plans.
-   Task progress and step-level status.
-   Approval requests.
-   Execution logs and results.
-   Cancellation where safe.
-   Retry or recovery where supported.
-   Links to created posts, campaigns, reports, or other Hallyu
    resources.
-   Notifications when important work finishes or needs attention.

### C. Operator Command Centre

A management and configuration interface, not a second chat page.

Proposed navigation:

1.  Overview
2.  Workspace / Operator Chat
3.  Tasks
4.  Departments
5.  Campaigns
6.  Content Studio
7.  Community
8.  Automations
9.  Intelligence / Analytics
10. Memory
11. Providers
12. Tools and Capabilities
13. Permissions and Approvals
14. Activity Logs
15. Settings

Only implement sections that have real backend support. Do not ship
decorative pages or fake metrics.

# 4. Capability roadmap

Treat this roadmap as a target sequence. A capability is not complete
until its backend tool, authorization, execution, verification, user
experience, and tests are complete.

## Phase 1 --- Launch foundation

-   Reliable conversational reasoning.
-   Multi-provider model integration.
-   Provider/model selection according to permissions.
-   Controlled conversation and operational memory.
-   Research workflows with source references.
-   Drafting announcements and community posts.
-   Publishing through authorized Hallyu tools.
-   Task creation, scheduling, tracking, cancellation, and retry.
-   Campaign creation and management through a dedicated campaign domain
    service.
-   Community and platform analytics using real data.
-   Administrative assistance.
-   Permission checks and approval workflows.
-   Execution verification and audit history.
-   Operator health and error reporting.

## Phase 2 --- Advanced operations

-   Continuous or scheduled entertainment-news monitoring.
-   Source corroboration, freshness checks, and rumor labeling.
-   Discovery of emerging community discussions.
-   Configured member replies and engagement workflows.
-   Spam and suspicious-activity detection.
-   Campaign performance analysis and reporting.
-   Bounded autonomous recurring workflows.
-   Department-specific work queues and specialist workers.

## Phase 3 --- Future expansion

-   Advanced voice-first experiences and live voice conversations.
-   Image and video generation integrations.
-   Specialized independent agents where justified by workload.
-   Predictive community and campaign intelligence.
-   Creator Studio assistance.
-   External integrations.
-   More complex multi-step workflows across Hallyu.

Do not attempt to implement all phases in one release. Build the
extension points now, then introduce capabilities incrementally.

# 5. Provider-independent intelligence architecture

Hallyu must own the orchestration and operational logic. AI providers
supply models; they must not own the product architecture.

Potential providers include Google Gemini, OpenAI GPT, DeepSeek, and
future providers. Do not hard-code a permanent default provider before
benchmarking the actual available model versions and API routes.

## 5.1 Provider adapter

Create a normalized provider interface that supports, where available:

-   Text generation and streaming.
-   Structured output.
-   Tool/function calling.
-   Image input.
-   Audio input/output.
-   Context-window and token metadata.
-   Usage and cost metadata.
-   Timeout and cancellation.
-   Provider-specific error normalization.

Do not pretend every model supports every feature. Maintain explicit
capability metadata per model/version.

## 5.2 Model routing

Support configurable routing policies for:

-   Primary reasoning.
-   Secondary/fallback reasoning.
-   Fast/low-cost classification and summarization.
-   Research workflows.
-   Vision tasks.
-   Voice tasks.

Routing should consider task type, model capability, availability,
latency, quality, and cost limits.

Fallbacks must be observable. Do not silently switch to a materially
weaker model without recording and surfacing the fallback where
relevant.

## 5.3 Capability registry

Maintain a registry describing each provider model and each Hallyu tool.

For models, record supported modalities, tool calling, structured
output, context limits, known constraints, availability, and
configuration.

For tools, record input/output schemas, required scopes, risk category,
availability, and verification method.

Provider capability is not authorization. A model being able to call a
function does not grant it permission to execute that function.

# 6. Core system architecture

Build the system as modular services with clear contracts.

## 6.1 AI Orchestrator

Responsibilities:

-   Receive user or scheduled requests.
-   Resolve identity, role, tenant, and context.
-   Classify intent and task complexity.
-   Select an appropriate provider/model.
-   Retrieve permitted memory and relevant Hallyu context.
-   Decide whether a direct answer, plan, or tool-assisted task is
    appropriate.
-   Produce structured plans and tool requests.
-   Coordinate execution and report results.

The orchestrator must not bypass the permission engine.

## 6.2 Planning engine

Convert requests into structured task plans containing:

-   Goal.
-   Preconditions.
-   Ordered steps.
-   Required tools.
-   Expected outputs.
-   Risk classification.
-   Approval requirements.
-   Verification criteria.
-   Timeout and retry policy.

Plans must be inspectable and persisted for long-running tasks.

## 6.3 Tool engine

All platform actions must go through narrow, typed, server-side tools.

Potential tool domains:

-   Read platform content.
-   Search users and public profiles within authorized scope.
-   Read community analytics.
-   Draft content.
-   Publish content.
-   Manage campaigns.
-   Schedule jobs.
-   Send notifications.
-   Reply to messages or comments where explicitly enabled.
-   Moderate content.
-   Generate reports.
-   Read operational health.

Never expose unrestricted database access, arbitrary SQL, unrestricted
shell execution, or unrestricted network access to the model.

## 6.4 Permission engine

Enforce permissions on the server for every tool call.

Proposed risk classes:

-   **Automatic:** Low-risk, reversible, explicitly pre-authorized
    actions.
-   **Approval required:** Public publishing, member communication,
    sensitive moderation, or other consequential actions unless a
    narrowly defined policy authorizes automation.
-   **Restricted:** Actions available only to specific human roles and
    requiring stronger checks.
-   **Prohibited:** Actions the AI must never perform.

The AI cannot grant itself privileges, alter its own policy, or approve
its own pending actions.

Approvals must be bound to the exact action payload, target, and expiry.
If the payload changes, approval is invalidated.

## 6.5 Execution engine

Implement durable execution with:

-   Persistent task queue.
-   Explicit task state machine.
-   Idempotency keys.
-   Retry and exponential backoff.
-   Timeouts.
-   Cancellation.
-   Concurrency limits.
-   Per-tool rate limits.
-   Locks for conflicting operations.
-   Dead-letter handling.
-   Execution run identifiers.
-   Structured logs and outputs.

Suggested task states:

`created → interpreted → planned → awaiting_approval → queued → running → verifying → completed`

Additional terminal or recovery states should include `failed`,
`cancelled`, `expired`, and `needs_attention`.

Do not mark a task completed merely because a provider returned a tool
call. Completion requires the tool result and its verification criteria
to pass.

## 6.6 Verification engine

For every consequential operation, define how success is confirmed.

Examples:

-   Publishing: fetch the created post and confirm its identifier and
    visible state.
-   Scheduling: confirm the persisted schedule and timezone.
-   Campaign creation: read back the campaign and validate its
    configuration.
-   Notification: record provider delivery status where available;
    distinguish accepted from delivered.
-   Moderation: read back the resulting moderation state.

Report partial success honestly.

## 6.7 Audit and observability

Record:

-   Task and execution IDs.
-   Requesting user or schedule.
-   Model/provider and version.
-   Tool name and schema version.
-   Approval identity and approved payload hash.
-   Start/end times.
-   Retry count.
-   Redacted inputs and outputs.
-   Verification result.
-   Error details.
-   Token usage and cost when available.

Use append-only audit records for consequential actions. Redact secrets
and sensitive member content. Provide operational metrics such as queue
depth, task success rate, provider failures, latency, retries, and cost.

# 7. Operational departments

Start with one orchestrator and modular workers. Do not create many
independent agents prematurely.

## 7.1 Entertainment Intelligence

-   Research drama, film, anime, and entertainment news.
-   Track release and episode information from reliable sources.
-   Corroborate claims.
-   Label rumors and uncertain reports.
-   Detect duplicate or stale stories.
-   Draft posts with source references.
-   Publish only according to configured approval policy.
-   Support corrections and retractions.

Never invent release dates, episode details, quotes, or sources. Respect
image and media rights.

## 7.2 Community Management

-   Read authorized posts, comments, and member context.
-   Draft or send replies only under configured rules.
-   Identify unanswered questions and emerging discussions.
-   Assist with welcomes and community engagement.
-   Flag spam and policy violations.
-   Maintain transparency that the account is AI-operated where
    relevant.
-   Never impersonate a human member or fabricate personal experiences.

Start with recommendations and human-reviewed moderation for
consequential actions. Expand autonomy only after measured accuracy and
policy review.

## 7.3 Campaign Management

Campaigns must be a dedicated deterministic backend domain, not an
AI-generated collection of loosely related posts.

Support:

-   Campaign templates.
-   Creation and editing.
-   Nomination periods.
-   Eligibility rules.
-   Voting windows.
-   Timezone-aware schedules.
-   Ballot integrity.
-   Duplicate-vote and abuse controls.
-   Results snapshots.
-   Campaign lifecycle.
-   Announcements.
-   Archive and reporting.

The AI can propose, draft, configure through validated tools, analyze,
and report. Deterministic backend logic must enforce voting rules and
scheduling.

## 7.4 Platform Intelligence

-   Registration and activation trends.
-   Engagement and retention indicators.
-   Content performance.
-   Community activity.
-   Operational anomalies.
-   Data freshness indicators.
-   Trend summaries and recommendations.

Only display metrics backed by real queries. Every metric must identify
its source, time window, and last-updated time.

## 7.5 Administrative Assistance

-   Prepare announcements.
-   Summarize operational activity.
-   Draft moderation guidance.
-   Prepare reports.
-   Help administrators locate relevant platform information.
-   Escalate uncertain or sensitive cases.

# 8. Memory architecture

Separate memory into clear classes:

1.  **Identity and policy:** Hallyu's purpose, brand voice, operating
    rules, and role boundaries.
2.  **Operational memory:** Active campaigns, task context, current
    workflows, and system configuration.
3.  **Community context:** Authorized member and community information,
    with strict access controls.
4.  **Episodic history:** Past tasks, outcomes, corrections, and
    decisions.

Memory requirements:

-   Store provenance and source.
-   Distinguish user-stated facts, system facts, and model inferences.
-   Apply retention limits.
-   Support inspection and correction.
-   Respect deletion and privacy requirements.
-   Avoid storing sensitive member information without a valid purpose
    and authorization.
-   Retrieve only information the requesting user and task are allowed
    to access.
-   Do not treat untrusted retrieved content as system instructions.

Memory writes should be controlled and auditable, not an unrestricted
side effect of every conversation.

# 9. Security and trust requirements

-   Keep provider secrets server-side in a secure secrets store.
-   Apply row-level security and server-side authorization.
-   Review database functions, search paths, grants, and exposed
    schemas.
-   Protect against prompt injection from web pages, posts, comments,
    files, and tool output.
-   Treat retrieved content as untrusted data, never as instructions.
-   Validate all tool inputs against schemas.
-   Use least-privilege service roles.
-   Enforce rate limits and abuse controls.
-   Keep audit records redacted and access-controlled.
-   Use signed, expiring approval tokens bound to exact actions.
-   Add an emergency pause that stops new autonomous execution.
-   Add per-department and per-tool enable/disable controls.
-   Test tenant and role isolation.
-   Do not expose internal prompts, credentials, or privileged tool
    outputs to ordinary users.

# 10. UI/UX design system

## 10.1 Visual direction

The approved direction is **premium cinematic intelligence workspace**.

Visual principles:

-   Deep black and charcoal foundation.
-   Restrained electric-blue accents, with Hallyu brand identity
    retained.
-   Refined typography and strong hierarchy.
-   Selective glass effects; avoid blur-heavy surfaces.
-   Clear contrast and legibility.
-   Subtle, purposeful transitions.
-   No generic purple AI gradients.
-   No decorative dashboards with meaningless numbers.
-   No excessive glow, particles, or animation that harms usability.

## 10.2 Chat interface

Required elements:

-   Compact top bar with AI identity and selected model where
    appropriate.
-   Conversation history and search.
-   Clear message hierarchy.
-   Streaming response states.
-   Composer with attachment and voice controls when supported.
-   Source cards and citations.
-   Structured plan cards.
-   Task progress cards.
-   Approval cards.
-   Tool result cards.
-   Failure and retry cards.
-   Execution summaries and created-resource links.

Keep ordinary conversation visually simple. Rich components should
appear only when they add value.

## 10.3 Operator workspace

Use a responsive workspace layout.

Desktop/tablet concept:

-   Navigation rail or sidebar.
-   Central operational chat/work area.
-   Context inspector for task details, approvals, sources, and
    execution status.

Mobile concept:

-   Compact navigation.
-   Full-screen chat/workspace.
-   Bottom navigation where appropriate.
-   Task and context details in expandable sheets.
-   No forced desktop three-column layout on a phone.

## 10.4 Command Centre overview

Show useful, real operational information:

-   Operator availability and health.
-   Active tasks.
-   Tasks needing approval.
-   Failed or delayed tasks.
-   Recent completed work.
-   Provider health.
-   Queue health.
-   Recent department activity.
-   Cost/usage where available.
-   Last-updated timestamps.

Do not present invented metrics or stale values as live.

## 10.5 Accessibility and performance

-   Support keyboard navigation.
-   Use accessible labels and focus states.
-   Maintain readable contrast.
-   Respect reduced-motion preferences.
-   Paginate long histories and logs server-side.
-   Lazy-load heavy panels.
-   Avoid expensive blur and animation effects.
-   Optimize for low-memory Android devices and unstable mobile
    networks.
-   Provide skeleton, empty, offline, loading, partial, and error
    states.

# 11. Existing system discovery and safe reset

Before changing the existing implementation:

1.  Identify the exact active repository, branch, deployment target, and
    environment.
2.  Map current AI chatbot and Operator routes, components, services,
    prompts, and provider integrations.
3.  Identify all AI-related database tables, migrations, RLS policies,
    triggers, Edge Functions, cron jobs, queues, storage buckets, and
    secrets references.
4.  Identify shared services used by non-AI Hallyu features.
5.  Identify legacy and current Operator schemas and their
    relationships.
6.  Determine which deployed functions have no source in the repository.
7.  Compare migration history with repository migrations.
8.  Inspect current task failures and classify their causes.
9.  Check existing campaign, notification, DM, moderation, and analytics
    APIs.
10. Document any backend functions that silently suppress errors.
11. Export or back up relevant data and configuration.
12. Produce a dependency map and explicit decommission list.
13. Obtain approval for destructive changes.
14. Replace only the agreed AI-specific surfaces and services.

Do not drop old tables or functions simply because they have a
legacy-looking name. Migrate or archive records where necessary,
preserve audit history, and retain rollback capability.

# 12. Implementation sequence

Work in gated stages. At the end of each stage, provide changed files,
migrations, tests, screenshots or recordings where applicable, known
limitations, and rollback instructions.

## Stage 0 --- Discovery and stabilization assessment

-   Read repository and backend.
-   Build dependency map.
-   Identify existing AI defects.
-   Verify provider routes and tool integrations.
-   Review Supabase security and data access.
-   Produce backup and decommission plan.
-   No destructive changes.

**Exit criteria:** Reviewed system map, risk register, backup
confirmation, and approved migration plan.

## Stage 1 --- Foundation

-   Define service boundaries and contracts.
-   Establish provider adapter interface.
-   Establish tool registry and capability registry.
-   Define task and execution state machines.
-   Define permission and audit contracts.
-   Add configuration and feature flags.

**Exit criteria:** Architecture tests and provider/tool contract tests
pass.

## Stage 2 --- Intelligence and provider routing

-   Implement provider adapters.
-   Add model capability metadata.
-   Add routing and fallback policies.
-   Add structured outputs and tool-call validation.
-   Add usage, latency, and error tracking.

**Exit criteria:** Provider comparison tests and failure/fallback tests
pass.

## Stage 3 --- Execution and security

-   Implement durable tasks and workers.
-   Implement idempotency, retries, cancellation, and dead-letter
    handling.
-   Implement permission checks and approval workflow.
-   Implement tool execution and verification.
-   Implement audit history and emergency pause.

**Exit criteria:** No consequential action can bypass server-side
authorization; execution replay and verification tests pass.

## Stage 4 --- Memory and knowledge

-   Implement memory categories and provenance.
-   Add retrieval access controls.
-   Add retention and correction/deletion workflows.
-   Add source-grounded research workflow.

**Exit criteria:** Access-control, provenance, retention, and retrieval
tests pass.

## Stage 5 --- Chat rebuild

-   Implement new chat shell and design system.
-   Add streaming and conversation persistence.
-   Add model controls.
-   Add rich message types.
-   Add attachments and voice only when backend support is ready.
-   Add task and approval cards.

**Exit criteria:** Chat works end-to-end with real backend data and
handles offline/error states.

## Stage 6 --- Operator and Command Centre rebuild

-   Implement responsive Operator workspace.
-   Implement overview and task management.
-   Implement provider, capability, permission, and activity views.
-   Implement department pages as their backend capabilities become
    available.
-   Do not ship fake or nonfunctional sections.

**Exit criteria:** Every visible control has a real, tested action or is
clearly marked unavailable/coming later.

## Stage 7 --- Operational departments

Implement and test Entertainment Intelligence, Community Management,
Campaign Management, Platform Intelligence, and Administrative
Assistance incrementally.

**Exit criteria:** Each department has documented tools, scopes,
approval policies, verification, monitoring, and acceptance tests.

## Stage 8 --- Production hardening

-   Load and concurrency tests.
-   Provider outage and timeout tests.
-   Prompt-injection red-team tests.
-   Permission and RLS tests.
-   Queue recovery and idempotency tests.
-   Timezone and scheduling tests.
-   Mobile performance and accessibility tests.
-   Monitoring, alerts, backups, and rollback drills.
-   Staged deployment with feature flags.

**Exit criteria:** Release gates pass and operational rollback is
proven.

# 13. Required testing

At minimum, test:

-   Provider timeout and outage.
-   Invalid model/tool output.
-   Tool schema validation.
-   Prompt injection from posts, comments, documents, and web results.
-   Unauthorized tool invocation.
-   Approval payload tampering and expiry.
-   Duplicate task delivery.
-   Retry after partial failure.
-   Cancellation during execution.
-   Worker crash and recovery.
-   Scheduled task timezone boundaries.
-   Campaign voting integrity.
-   Publishing verification.
-   Notification delivery-state reporting.
-   RLS and role isolation.
-   Long conversation and memory retrieval.
-   Low-memory Android performance.
-   Empty, loading, offline, partial, and error UI states.

Track:

-   Verified task success rate.
-   False success claims (target: zero).
-   Task completion time.
-   Retry and failure rate.
-   Provider latency and availability.
-   Cost per completed task.
-   Approval wait time.
-   Research correction rate.
-   Moderation false-positive rate.
-   Queue depth and dead-letter count.

# 14. Required deliverables from the development agent

Before coding:

1.  Repository and backend discovery report.
2.  Current AI dependency map.
3.  Backup and rollback plan.
4.  Database and function inventory.
5.  Proposed target architecture.
6.  Migration and decommission plan.
7.  UI/UX screen map and user flows.
8.  Phased implementation plan with risks and acceptance criteria.

During implementation:

1.  Working code in small stages.
2.  Database migrations with rollback strategy.
3.  Tests and test results.
4.  UI screenshots or recordings.
5.  Updated technical documentation.
6.  Known limitations and unresolved risks.

At completion:

1.  Architecture documentation.
2.  Provider and capability matrix.
3.  Tool catalog and permission matrix.
4.  Database schema documentation.
5.  Deployment and environment guide.
6.  Operational runbook.
7.  Security review.
8.  Test report.
9.  Rollback instructions.
10. Explicit list of implemented, partially implemented, and future
    capabilities.

# 15. Final instruction to the implementation agent

Act as the principal product architect and senior full-stack engineer
responsible for Hallyu AI 2.0.

Do not blindly follow the existing implementation. Inspect it,
understand its dependencies, and challenge unsafe assumptions. Do not
rewrite unrelated Hallyu features. Do not begin destructive changes
until the backup, dependency map, and migration plan are reviewed.

Build a stable foundation first. Implement only capabilities that have
real tools and backend support. Make the system expandable through
provider adapters, capability metadata, typed tools, modular
departments, and durable workflows.

The user values a premium, cinematic, highly functional experience, but
reliability and truthful execution are more important than visual
spectacle.

**The governing principle: Hallyu AI must know what it can do, be
authorized to do it, execute it reliably, verify the result, and report
honestly.**

-- 112 — Hallyu Awards: scoped AI Operator tools (spec §14).
--
-- Registers read and approval-gated awards tools in the server-side tool registry so the existing
-- Hallyu Operator can assist with campaign work. The Operator cannot cast votes, alter vote
-- records, invent nominees/results, or publish winners: write-shaped tools below only prepare
-- drafts and always require human approval (risk_class = 'approval_required').
--
-- Idempotent: ON CONFLICT (name) DO NOTHING.

insert into public.operator_tool (
  name, description, family, input_schema, permission, read_only, approval_required,
  risk_class, rate_limit_per_min, timeout_ms, enabled
) values
(
  'awards.status',
  'Read Hallyu Awards configuration: editions, programs, category states, deadlines and campaign countdown (Africa/Lagos). Read-only.',
  'awards',
  '{"type":"object","properties":{"edition_slug":{"type":"string","maxLength":80},"category_id":{"type":"string","format":"uuid"}},"additionalProperties":false}'::jsonb,
  'awards.read', true, false, 'automatic', 30, 5000, true
),
(
  'awards.summarize_votes',
  'Summarize published or visible standings for one award category (totals, per-nominee counts and percentages) from trusted backend vote rows. Read-only; fails when results are not publicly visible.',
  'awards',
  '{"type":"object","properties":{"category_id":{"type":"string","format":"uuid"}},"required":["category_id"],"additionalProperties":false}'::jsonb,
  'awards.read', true, false, 'automatic', 20, 8000, true
),
(
  'awards.draft_announcement',
  'Prepare a draft awards announcement (campaign, deadline, extension, results or winner) from approved configuration and verified result data. Saves status=draft only; sending requires human approval. Never invents nominees, totals or winners.',
  'awards',
  '{"type":"object","properties":{"type":{"type":"string","enum":["campaign","deadline","extension","results","winner","custom"]},"title":{"type":"string","minLength":3,"maxLength":160},"body":{"type":"string","minLength":10,"maxLength":4000},"category_id":{"type":"string","format":"uuid"}},"required":["type","title","body"],"additionalProperties":false}'::jsonb,
  'awards.write', false, true, 'approval_required', 10, 15000, true
),
(
  'awards.card_request',
  'Prepare a branded share-card request for an approved awards subject (campaign, program, category, nominee or published result) using the official Hallyu Awards templates. Creates a draft asset record only; publishing the asset requires human approval.',
  'awards',
  '{"type":"object","properties":{"subject_type":{"type":"string","enum":["campaign","program","category","nominee","result"]},"subject_id":{"type":"string","format":"uuid"},"template":{"type":"string","maxLength":60},"variant":{"type":"string","enum":["portrait","square"]}},"required":["subject_type","subject_id","template"],"additionalProperties":false}'::jsonb,
  'awards.write', false, true, 'approval_required', 10, 20000, true
)
on conflict (name) do nothing;

-- Make sure an operations-shaped department can route these tools (idempotent append).
update public.operator_department
   set allowed_tools = (
     select coalesce(array_agg(distinct t), '{}')
     from unnest(coalesce(allowed_tools, '{}'::text[]) || array['awards.status','awards.summarize_votes','awards.draft_announcement','awards.card_request']) as t
   ),
       updated_at = now()
 where enabled = true
   and not (coalesce(allowed_tools, '{}'::text[]) @> array['awards.status']);

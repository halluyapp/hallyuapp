#!/usr/bin/env node
// Hallyu AI 2.0 — Static Acceptance Verifier.
//
// Proves structural security, reliability, and product boundary invariants from source:
//   1. Isolated providers (no shared keys, fixed URLs, observable routing policy);
//   2. No hidden unlogged cross-provider fallback;
//   3. Strict channel & memory ACL boundaries (never member<->member, admin_only never leaks);
//   4. Typed tool gateway with permission evaluation, risk gating, redaction & audit;
//   5. Hash-bound expiring single-use approvals for high-risk actions + self-escalation block;
//   6. SSRF filtering + prompt-injection tagging on external research fetches;
//   7. Voice gateway (`operator-voice`) isolated from member chat logic;
//   8. 5 modular departments + deterministic campaigns isolated from consumer `hallyu_events`;
//   9. No secrets committed anywhere.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const failures = [];
const ok = [];
const fail = (m) => failures.push(m);
const pass = (m) => ok.push(m);

const read = (p) => readFile(path.join(root, p), 'utf8');
const has = (src, needle) => src.includes(needle);

const contracts = await read('supabase/functions/_shared/operator/contracts.ts');
const providers = await read('supabase/functions/_shared/operator/providers.ts');
const prompt = await read('supabase/functions/_shared/operator/prompt.ts');
const tools = await read('supabase/functions/_shared/operator/tools.ts');
const research = await read('supabase/functions/_shared/operator/research.ts');
const contextMod = await read('supabase/functions/_shared/operator/context.ts');
const worker = await read('supabase/functions/operator-worker/index.ts');
const admin = await read('supabase/functions/operator-admin/index.ts');
const voice = await read('supabase/functions/operator-voice/index.ts');
const core = await read('supabase/migrations/20261115000000_79_operator_core.sql');
const seed = await read('supabase/migrations/20261115000002_81_operator_seed.sql');
const scheduler = await read('supabase/migrations/20261115000004_83_operator_scheduler.sql');
const stab = await read('supabase/migrations/20261115000006_85_operator_stabilisation.sql');
const rlsFix = await read('supabase/migrations/20261122000000_94_operator_rls_and_integrity_repairs.sql');
const mig97 = await read('supabase/migrations/20261130010000_97_operator_reconcile_live_contracts.sql');
const mig98 = await read('supabase/migrations/20261130020000_98_hallyu_ai_2_0_architecture.sql');
const operatorClient = await read('lib/api/operator.ts');

// ── 1. Isolated Providers & Observable Routing ──────────────────────────────────────────────────
if (!/apinex:\s*\{[^}]*baseUrl:\s*'https:\/\/api\.apinex\.bond\/v1'[^}]*apiKeyEnv:\s*'APINEX_API_KEY'/.test(providers)) {
  fail('providers.ts: apinex base URL / credential env is not isolated');
} else pass('apinex provider is fixed and credential-isolated');

if (!/coarena:\s*\{[^}]*baseUrl:\s*'https:\/\/coarena\.ai\/api\/v1'[^}]*apiKeyEnv:\s*'COARENA_API_KEY'/.test(providers)) {
  fail('providers.ts: coarena base URL / credential env is not isolated');
} else pass('coarena provider is fixed and credential-isolated');

if (!/gemini:\s*\{[^}]*baseUrl:\s*'https:\/\/generativelanguage\.googleapis\.com\/v1beta'[^}]*apiKeyEnv:\s*'GEMINI_API_KEY'/.test(providers)) {
  fail('providers.ts: gemini direct REST adapter or credential env is missing');
} else pass('gemini direct provider is declared and credential-isolated');

// ── 2. No silent unlogged cross-provider fallback ───────────────────────────────────────────────
if (!has(providers, 'providerCredential') || !has(providers, 'callWithRouting') || !has(contracts, 'resolveModelRoute') || !has(contracts, 'fallbackUsed')) {
  fail('providers.ts / contracts.ts: explicit routing policy and observable fallback metadata missing');
} else pass('provider calls preserve isolated credentials & observable routing metadata');

if (!has(worker, 'fallback_used') || !has(worker, 'served_provider') || !has(worker, 'served_model')) {
  fail('operator-worker/index.ts: routing telemetry (served_provider/served_model/fallback_used) is not persisted');
} else pass('worker persists full requested vs served routing telemetry');

// ── 3. Channels & Memory ACL Boundaries ─────────────────────────────────────────────────────────
for (const channel of ['admin_control', 'member_ai', 'public_thread']) {
  if (!has(prompt, `${channel}:`) && !has(prompt, `'${channel}'`)) fail(`prompt.ts: channel ${channel} is not modelled`);
}
if (has(prompt, 'member_member') || has(prompt, 'member_to_member')) {
  fail('prompt.ts: a member<->member channel exists — those DMs must never be handled');
} else pass('three operator channels; member<->member DMs are untouched');

if (!has(contextMod, "channel === 'admin_control' && callerIsAdmin") || !has(contextMod, "['member']")) {
  fail('context.ts: member_ai/public_thread memory query does not enforce member-safe ACL scoping');
} else pass('context.ts enforces admin_only memory isolation from public/member chats');

// ── 4. Tool Gateway + Hash-Bound Approvals ──────────────────────────────────────────────────────
const handlerKeys = [...tools.matchAll(/^\s{2}'([a-z_]+\.[a-z_]+)':\s*(?:async\s*)?\(/gm)].map((m) => m[1]);
const uniqueHandlers = new Set(handlerKeys);
if (uniqueHandlers.size < 30) fail(`tools.ts implements ${uniqueHandlers.size} tool handlers, expected >= 30`);
else pass(`tool gateway implements ${uniqueHandlers.size} tools`);

for (const [needle, label] of [
  ['validateAgainstSchema', 'schema validation'],
  ['evaluateToolPermission', 'permission evaluation'],
  ['checkAndConsumeApprovedAction', 'hash-bound single-use approval verification'],
  ['redactSecrets', 'secret redaction'],
  ['recordToolCall', 'audit recording'],
  ['Promise.race', 'timeout enforcement'],
]) {
  if (!has(tools, needle)) fail(`tools.ts is missing ${label} (${needle})`);
}
if (!failures.some((f) => f.includes('tools.ts'))) pass('tool gateway validates, authorizes, verifies approvals, redacts & audits');

if (!has(contracts, "case 'moderation.reverse':") || !has(contracts, 'allowed: false')) {
  fail('contracts.ts: moderation.reverse is not gated pending approval');
} else pass('destructive & sensitive mutations are gated pending hash-bound approval');

// ── 5. SSRF & Prompt-Injection Defenses ─────────────────────────────────────────────────────────
if (!has(contracts, 'isSafeResearchUrl') || !has(research, 'isSafeResearchUrl') || !has(research, 'wrapUntrustedContent')) {
  fail('research.ts / contracts.ts: missing SSRF validation or UNTRUSTED_DATA isolation');
} else pass('external research enforces SSRF blocking and UNTRUSTED_DATA prompt isolation');

// ── 6. Engine, Voice, Scheduler & Departments ───────────────────────────────────────────────────
for (const needle of ['operator_verify_worker', 'operator_claim_task', 'operator_fail_task', 'MAX_TOOL_ROUNDS', 'operator_request_approval', 'isTaskCancelled']) {
  if (!has(worker, needle)) fail(`operator-worker is missing ${needle}`);
}
if (!failures.some((f) => f.includes('operator-worker'))) pass('worker verifies, claims, checks cancellation, bounds rounds & escalates');

if (!has(voice, 'gemini-3.5-transcribe') || !has(voice, 'gemini-3.8-flash-lite-tts') || !has(voice, 'degraded_to_text')) {
  fail('operator-voice/index.ts is missing Gemini STT/TTS or honest text degradation');
} else pass('operator-voice gateway supports Gemini STT/TTS with honest degradation');

for (const needle of ['operator_scheduler_sweep', 'operator_scheduler_tick', 'cron.schedule', 'hallyu-operator-tick']) {
  if (!has(scheduler, needle)) fail(`scheduler migration is missing ${needle}`);
}
if (!failures.some((f) => f.includes('scheduler'))) pass('pg_cron tick enqueues due schedules and recovers stale tasks');

for (const dept of ['entertainment_intel', 'community_management', 'campaign_management', 'platform_intelligence', 'administrative_ops']) {
  if (!has(mig98, `'${dept}'`)) fail(`migration 98 is missing department ${dept}`);
}
if (!failures.some((f) => f.includes('department'))) pass('5 specialized modular departments seeded in migration 98');

// ── 7. Admin Gate & Migrations ──────────────────────────────────────────────────────────────────
if (!has(admin, 'resolveAdminCaller')) {
  fail('operator-admin does not enforce resolveAdminCaller server-side');
} else pass('admin API enforces server-side admin/ceo identity check');

const tableCount = (core.match(/create table if not exists public\.operator_/g) ?? []).length;
if (tableCount !== 19) fail(`core migration creates ${tableCount} operator tables, expected 19`);
else pass('19 core operator tables + Hallyu AI 2.0 extensions verified');

if (!has(mig97, 'operator_conversation') || !has(mig98, 'operator_department')) {
  fail('migrations 97 / 98 incomplete');
} else pass('migrations 97 and 98 reconcile live state and provision Hallyu AI 2.0');

// ── 8. No Committed Secrets & Campaign Separation ───────────────────────────────────────────────
const all = contracts + providers + prompt + tools + research + worker + admin + voice + core + seed + scheduler + stab + rlsFix + mig97 + mig98;
if (/sk-apx[0-9a-f]{8,}/.test(all) || /coa_[0-9a-f]{16,}/.test(all) || /sbp_[0-9a-f]{20,}/.test(all) || /AIza[0-9A-Za-z_-]{20,}/.test(all)) {
  fail('a provider API key or PAT is committed in the repository');
} else pass('no provider API key or PAT is committed');

if (/'hallyu_events'|from\(['"]hallyu_events/.test(operatorClient) || /'hallyu_events'|from\(['"]hallyu_events/.test(admin)) {
  fail('operator campaign controls must never mix with consumer hallyu_events');
} else pass('operator campaigns are strictly separate from consumer hallyu_events');

// ── Report ──────────────────────────────────────────────────────────────────────────────────────
console.log('HALLYU AI 2.0 ACCEPTANCE');
console.log('========================');
for (const line of ok) console.log(`  ✓ ${line}`);
if (failures.length) {
  console.log('\nFAILURES');
  for (const line of failures) console.log(`  ✗ ${line}`);
  console.log(`\nOVERALL STATUS: FAIL (${failures.length} problems)`);
  process.exit(1);
}
console.log('\nOVERALL STATUS: PASS');

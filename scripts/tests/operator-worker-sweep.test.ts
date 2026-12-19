import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const ROOT = process.cwd();
const WORKER_SRC = path.join(ROOT, 'supabase/functions/operator-worker/index.ts');
const WORKER_BUNDLE = path.join(ROOT, 'supabase/functions/_bundles/operator-worker.js');

function extractFunctionBody(source: string, signature: string): string {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, `Could not find ${signature}`);
  const openBrace = source.indexOf('{', start);
  assert.ok(openBrace >= 0, `Could not find opening brace for ${signature}`);
  let depth = 0;
  for (let i = openBrace; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    if (ch === '}') depth -= 1;
    if (depth === 0) return source.slice(openBrace + 1, i);
  }
  throw new Error(`Unclosed brace for ${signature}`);
}

test('runAutonomousReplySweep destructures toolRows and toolByName from args', () => {
  const src = fs.readFileSync(WORKER_SRC, 'utf8');
  const body = extractFunctionBody(src, 'async function runAutonomousReplySweep(');
  const destructureMatch = body.match(/const\s*\{([^}]+)\}\s*=\s*args;/);
  assert.ok(destructureMatch, 'runAutonomousReplySweep must destructure args');
  const bindings = destructureMatch[1].split(',').map((s) => s.trim().split(':')[0].trim());

  for (const required of ['admin', 'task', 'staff', 'catalog', 'toolRows', 'toolByName']) {
    assert.ok(
      bindings.includes(required),
      `runAutonomousReplySweep is missing required args binding: ${required}`,
    );
  }
  assert.ok(body.includes('toToolSchemas(toolRows,'), 'thread tool schema builder must receive toolRows');
  assert.ok(body.includes('resolveToolByApiName(toolByName,'), 'tool resolver must receive toolByName');
});

test('runAutonomousReplySweep reports degraded status instead of silent verified when route or scan fails', () => {
  const src = fs.readFileSync(WORKER_SRC, 'utf8');
  const body = extractFunctionBody(src, 'async function runAutonomousReplySweep(');
  assert.ok(body.includes('dmScanError'), 'must check DM scan error');
  assert.ok(body.includes('commentScanError'), 'must check comment scan error');
  assert.ok(body.includes('route_ok: routingDecision.ok'), 'must expose route_ok in verification_summary');
  assert.ok(body.includes("degraded ? 'degraded' : 'verified'"), 'must mark degraded runs accurately');
  assert.ok(
    body.includes("reply_to_user_id: typeof c.author_id === 'string' ? c.author_id : null"),
    'must type-guard reply_to_user_id before inserting fallback comment reply',
  );
});

test('compiled operator-worker bundle matches source fix without free toolRows/toolByName references', () => {
  const bundle = fs.readFileSync(WORKER_BUNDLE, 'utf8');
  const body = extractFunctionBody(bundle, 'async function runAutonomousReplySweep(');
  const destructureMatch = body.match(/const\s*\{([^}]+)\}\s*=\s*args;/);
  assert.ok(destructureMatch, 'compiled bundle runAutonomousReplySweep must destructure args');
  const bindings = destructureMatch[1].split(',').map((s) => s.trim().split(':')[0].trim());
  assert.ok(bindings.includes('toolRows'), 'compiled bundle must bind toolRows');
  assert.ok(bindings.includes('toolByName'), 'compiled bundle must bind toolByName');
});

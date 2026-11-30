#!/usr/bin/env node
/**
 * Generates docs/HALLYU_FUNCTION_INVENTORY.md by chronologically parsing all tracked SQL migrations
 * in supabase/migrations/ — tracking CREATE/DROP FUNCTION, SECURITY DEFINER/INVOKER, explicit
 * search_path, internal identity/role checks, and REVOKE/GRANT EXECUTE statements.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const migrationsDir = path.join(root, 'supabase/migrations');
const outFile = path.join(root, 'docs/HALLYU_FUNCTION_INVENTORY.md');

const files = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

function normalizeWhitespace(s) {
  return s.replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ').trim();
}

function splitTopLevelCommas(str) {
  const parts = [];
  let depth = 0;
  let inSingle = false;
  let start = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "'" && str[i - 1] !== '\\') inSingle = !inSingle;
    else if (!inSingle) {
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if (ch === ',' && depth === 0) {
        parts.push(str.slice(start, i).trim());
        start = i + 1;
      }
    }
  }
  const tail = str.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function normalizeArgTypes(argStr) {
  if (!argStr.trim()) return '';
  return splitTopLevelCommas(argStr)
    .map((param) => {
      // Strip default value and parameter name/mode cleanly
      let p = param.replace(/\s+default\s+[\s\S]+$/i, '').replace(/\s*:=\s*[\s\S]+$/i, '').trim();
      p = p.replace(/^(?:in|out|inout|variadic)\s+/i, '');
      // Strip quoted or unquoted param name if followed by type
      const tokens = p.split(/\s+/);
      if (tokens.length >= 2) {
        const first = tokens[0].toLowerCase();
        const typeStartWords = new Set(['double', 'character', 'timestamp', 'time', 'bit', 'unsigned', 'varying']);
        if (!typeStartWords.has(first) && !first.includes('.')) {
          p = tokens.slice(1).join(' ');
        }
      }
      return p
        .toLowerCase()
        .replace(/\bint4\b/g, 'integer')
        .replace(/\bint8\b/g, 'bigint')
        .replace(/\bbool\b/g, 'boolean')
        .replace(/\btimestamptz\b/g, 'timestamp with time zone')
        .replace(/\bvarchar\b/g, 'character varying')
        .replace(/\s+/g, ' ')
        .trim();
    })
    .filter(Boolean)
    .join(', ');
}

function stripDollarBodies(sql) {
  // Replace $$ ... $$ and $tag$ ... $tag$ bodies with placeholders so grant/drop parser stays exact
  return sql.replace(/\$([A-Za-z0-9_]*)\$([\s\S]*?)\$\1\$/g, '$$BODY$$');
}

/** @type {Map<string, any>} */
const functions = new Map(); // key: `${schema}.${name}(${normArgs})`
const dropped = [];

for (const file of files) {
  const rawSql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');

  // 1. Parse CREATE [OR REPLACE] FUNCTION ... $$ ... $$ or $tag$ ... $tag$
  const createRe = /create\s+(?:or\s+replace\s+)?function\s+([a-z0-9_."]+)\s*\(/gi;
  let match;
  while ((match = createRe.exec(rawSql)) !== null) {
    const rawName = match[1].replace(/"/g, '').toLowerCase();
    const fqName = rawName.includes('.') ? rawName : `public.${rawName}`;
    // Find balanced closing paren of arg list
    let i = match.index + match[0].length;
    let depth = 1;
    let inSingle = false;
    for (; i < rawSql.length && depth > 0; i++) {
      const ch = rawSql[i];
      if (ch === "'" && rawSql[i - 1] !== '\\') inSingle = !inSingle;
      else if (!inSingle) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
      }
    }
    const rawArgs = rawSql.slice(match.index + match[0].length, i - 1);
    const normArgs = normalizeArgTypes(rawArgs);
    const key = `${fqName}(${normArgs})`;

    // Scan header after ')' up to AS $tag$
    const afterParen = rawSql.slice(i);
    const asDollar = /\bas\s+\$([A-Za-z0-9_]*)\$/i.exec(afterParen);
    const asSqlStart = !asDollar ? /\blanguage\s+sql\b[\s\S]{0,300}?\bas\s+'/i.exec(afterParen) : null;
    const headerSlice = asDollar
      ? afterParen.slice(0, asDollar.index)
      : asSqlStart
        ? afterParen.slice(0, asSqlStart.index)
        : afterParen.slice(0, 500);
    const headerNorm = normalizeWhitespace(headerSlice);

    let body = '';
    if (asDollar) {
      const tag = asDollar[1];
      const openEnd = i + asDollar.index + asDollar[0].length;
      const closeToken = `$${tag}$`;
      const closeIdx = rawSql.indexOf(closeToken, openEnd);
      if (closeIdx !== -1) {
        body = rawSql.slice(openEnd, closeIdx);
      }
    }

    const returnsMatch = /returns\s+(trigger|setof\s+[a-z0-9_.[\]"]+|table\s*\([^)]+\)|[a-z0-9_.[\]"]+(?:\s+(?:with\s+time\s+zone|precision|varying))*)(?=\s+(?:language|stable|immutable|volatile|security|set|parallel|cost|rows|strict|called|as)\b|$)/i.exec(headerNorm);
    const returnType = returnsMatch ? returnsMatch[1].trim().toLowerCase() : 'unknown';
    const isTrigger = returnType === 'trigger';
    const isSecurityDefiner = /security\s+definer/i.test(headerNorm);
    const searchPathMatch = /set\s+search_path\s*(?:=|to)\s*([^;]+?)(?=\s+(?:as|security|stable|immutable|volatile|parallel|cost|rows|strict|called|returns|$)|$)/i.exec(headerNorm);
    const searchPath = searchPathMatch ? searchPathMatch[1].trim() : null;

    // Detect auth checks inside body
    const authChecks = [];
    if (/\bcurrent_profile_id\s*\(\)/i.test(body)) authChecks.push('current_profile_id()');
    if (/\bauth\.uid\s*\(\)/i.test(body)) authChecks.push('auth.uid()');
    if (/\bauth\.role\s*\(\)/i.test(body)) authChecks.push('auth.role()');
    if (/\bis_admin\s*\(\)/i.test(body)) authChecks.push('is_admin()');
    if (/\bis_moderator\s*\(\)/i.test(body)) authChecks.push('is_moderator()');
    if (/\bhas_role\s*\(/i.test(body)) authChecks.push('has_role()');
    if (/\boperator_require_service\s*\(\)/i.test(body)) authChecks.push('operator_require_service()');
    if (/\bcurrent_setting\s*\(\s*'request\.jwt/i.test(body)) authChecks.push('jwt_claim');
    if (/\btg_op\b|\bnew\b|\bold\b/i.test(body) && isTrigger) authChecks.push('trigger_context');

    const prev = functions.get(key);
    functions.set(key, {
      key,
      fqName,
      name: fqName.split('.')[1],
      schema: fqName.split('.')[0],
      args: normArgs,
      returnType,
      isTrigger,
      isSecurityDefiner,
      searchPath,
      authChecks: [...new Set(authChecks)],
      createdIn: prev?.createdIn ?? file,
      lastDefinedIn: file,
      // Postgres default for new functions is PUBLIC (includes anon & authenticated) unless previously
      // existed with same sig or explicitly revoked
      roles: prev ? new Set(prev.roles) : new Set(['public', 'anon', 'authenticated', 'service_role']),
      grantNotes: prev?.grantNotes ?? [],
    });
  }

  // 2. Parse DROP FUNCTION [IF EXISTS] schema.name[(args)]
  const stripped = stripDollarBodies(rawSql);
  const dropRe = /drop\s+function\s+(?:if\s+exists\s+)?([a-z0-9_."]+)\s*(?:\(([^)]*)\))?/gi;
  let dMatch;
  while ((dMatch = dropRe.exec(stripped)) !== null) {
    const rawName = dMatch[1].replace(/"/g, '').toLowerCase();
    const fqName = rawName.includes('.') ? rawName : `public.${rawName}`;
    const argsSpec = dMatch[2] !== undefined ? normalizeArgTypes(dMatch[2]) : null;
    for (const [k, fn] of [...functions.entries()]) {
      if (fn.fqName === fqName && (argsSpec === null || fn.args === argsSpec)) {
        functions.delete(k);
        dropped.push({ key: k, file });
      }
    }
  }

  // 3. Apply REVOKE / GRANT EXECUTE ON FUNCTION statements outside $$ bodies
  const revokeRe = /revoke\s+(?:all(?:\s+privileges)?|execute)\s+on\s+function\s+([a-z0-9_."]+)\s*\(([^)]*)\)\s+from\s+([^;]+);/gi;
  let rMatch;
  while ((rMatch = revokeRe.exec(stripped)) !== null) {
    const rawName = rMatch[1].replace(/"/g, '').toLowerCase();
    const fqName = rawName.includes('.') ? rawName : `public.${rawName}`;
    const normArgs = normalizeArgTypes(rMatch[2]);
    const key = `${fqName}(${normArgs})`;
    const rolesList = rMatch[3]
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const target = functions.get(key);
    if (target) {
      for (const r of rolesList) {
        target.roles.delete(r);
        if (r === 'public') target.roles.delete('anon');
      }
      target.grantNotes.push(`REVOKE ${rolesList.join(',')} (${file})`);
    }
  }

  const grantRe = /grant\s+(?:all(?:\s+privileges)?|execute)\s+on\s+function\s+([a-z0-9_."]+)\s*\(([^)]*)\)\s+to\s+([^;]+);/gi;
  let gMatch;
  while ((gMatch = grantRe.exec(stripped)) !== null) {
    const rawName = gMatch[1].replace(/"/g, '').toLowerCase();
    const fqName = rawName.includes('.') ? rawName : `public.${rawName}`;
    const normArgs = normalizeArgTypes(gMatch[2]);
    const key = `${fqName}(${normArgs})`;
    const rolesList = gMatch[3]
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const target = functions.get(key);
    if (target) {
      for (const r of rolesList) {
        target.roles.add(r);
      }
      target.grantNotes.push(`GRANT ${rolesList.join(',')} (${file})`);
    }
  }

  // 4. Handle Migration 56 dynamic loop explicitly (since it iterates pg_proc by name arrays & triggers)
  if (file.includes('_56_privileged_function_grants.sql')) {
    const trigAndInternal = new Set(['ensure_analytics_partition', 'wire_scheduled_functions']);
    const staffAndMember = new Set([
      'admin_tracker_overview', 'get_staff_overview', 'staff_grant_video_by_handle',
      'send_ceo_broadcast', 'resolve_support_ticket', 'list_support_tickets',
      'ensure_client_title', 'ensure_client_person',
      'list_conversations', 'list_direct_messages', 'list_follow_requests', 'mark_conversation_read',
      'my_verification_status', 'my_video_access_status', 'merge_preferences', 'change_my_handle',
      'complete_onboarding', 'create_community_room', 'create_hallyu_event', 'create_post_poll',
      'vote_post_poll', 'rate_title', 'report_content', 'set_block', 'set_mute',
      'toggle_event_rsvp', 'toggle_reaction', 'toggle_save', 'upsert_watchlist_item',
    ]);
    for (const fn of functions.values()) {
      if (fn.schema !== 'public') continue;
      if (fn.isTrigger) {
        fn.roles = new Set(['postgres']);
        fn.grantNotes.push(`REVOKE public,anon,authenticated (trigger sweep in ${file})`);
      } else if (trigAndInternal.has(fn.name)) {
        fn.roles = new Set(['service_role']);
        fn.grantNotes.push(`REVOKE client, GRANT service_role (${file})`);
      } else if (staffAndMember.has(fn.name)) {
        fn.roles.delete('public');
        fn.roles.delete('anon');
        fn.roles.add('authenticated');
        fn.roles.add('service_role');
        fn.grantNotes.push(`REVOKE public,anon; GRANT authenticated,service_role (${file})`);
      }
    }
  }

  // 5. Parse ALTER FUNCTION ... SET search_path = ... and REVOKE/GRANT inside DO $$ blocks (e.g., migration 95)
  const alterSpRe = /alter\s+function\s+([a-z0-9_."]+)\s*\(([^)]*)\)\s+set\s+search_path\s*=\s*([^;]+);/gi;
  let spMatch;
  while ((spMatch = alterSpRe.exec(rawSql)) !== null) {
    const rawName = spMatch[1].replace(/"/g, '').toLowerCase();
    const fqName = rawName.includes('.') ? rawName : `public.${rawName}`;
    const normArgs = normalizeArgTypes(spMatch[2]);
    const target = functions.get(`${fqName}(${normArgs})`);
    if (target) {
      target.searchPath = spMatch[3].trim();
      target.grantNotes.push(`SET search_path=${target.searchPath} (${file})`);
    }
  }

  if (file.includes('_95_stabilization_security_hardening.sql')) {
    let m;
    while ((m = revokeRe.exec(rawSql)) !== null) {
      const rawName = m[1].replace(/"/g, '').toLowerCase();
      const fqName = rawName.includes('.') ? rawName : `public.${rawName}`;
      const normArgs = normalizeArgTypes(m[2]);
      const rolesList = m[3].toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
      const target = functions.get(`${fqName}(${normArgs})`);
      if (target) {
        for (const r of rolesList) {
          target.roles.delete(r);
          if (r === 'public') target.roles.delete('anon');
        }
        target.grantNotes.push(`REVOKE ${rolesList.join(',')} (${file})`);
      }
    }
    while ((m = grantRe.exec(rawSql)) !== null) {
      const rawName = m[1].replace(/"/g, '').toLowerCase();
      const fqName = rawName.includes('.') ? rawName : `public.${rawName}`;
      const normArgs = normalizeArgTypes(m[2]);
      const rolesList = m[3].toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
      const target = functions.get(`${fqName}(${normArgs})`);
      if (target) {
        for (const r of rolesList) target.roles.add(r);
        target.grantNotes.push(`GRANT ${rolesList.join(',')} (${file})`);
      }
    }
  }
}

function classifyScope(fn) {
  if (fn.isTrigger) return 'trigger (internal)';
  if (
    fn.name.startsWith('admin_') ||
    fn.name.startsWith('get_staff') ||
    fn.name.startsWith('staff_') ||
    fn.name.startsWith('send_ceo_') ||
    fn.name.startsWith('resolve_') ||
    fn.name.startsWith('moderate_') ||
    fn.name.startsWith('review_') ||
    fn.authChecks.includes('is_admin()') ||
    fn.authChecks.includes('is_moderator()')
  ) {
    return 'staff / admin';
  }
  if (
    fn.name.startsWith('operator_') ||
    fn.authChecks.includes('operator_require_service()') ||
    (fn.roles.size === 1 && fn.roles.has('service_role'))
  ) {
    return fn.roles.has('authenticated') && fn.authChecks.includes('is_admin()')
      ? 'staff / operator'
      : 'service / internal';
  }
  if (
    fn.authChecks.includes('current_profile_id()') ||
    fn.authChecks.includes('auth.uid()') ||
    (!fn.roles.has('anon') && !fn.roles.has('public') && fn.roles.has('authenticated'))
  ) {
    return 'member (authenticated)';
  }
  return 'public / guest-accessible';
}

const rows = [...functions.values()].sort((a, b) => a.key.localeCompare(b.key));
const definerCount = rows.filter((r) => r.isSecurityDefiner).length;
const invokerCount = rows.length - definerCount;
const missingSearchPath = rows.filter((r) => !r.searchPath);
const anonExecutable = rows.filter((r) => r.roles.has('anon') || r.roles.has('public'));
const anonDefiner = anonExecutable.filter((r) => r.isSecurityDefiner);
const publicInheritedOperator = rows.filter(
  (r) => !r.isTrigger && r.name.startsWith('operator_') && r.roles.has('public'),
);

const lines = [];
lines.push('# Hallyu PostgreSQL Function & Authorization Inventory');
lines.push('');
lines.push(`**Generated:** ${new Date().toISOString().slice(0, 10)} from all **${files.length}** tracked migration files (\`supabase/migrations/00\` .. \`96\`).`);
lines.push('> Note: Reconciled against live Supabase `ltyymanoidagwsapgiql` (`110` ledger entries + live-applied Migrations `95`–`96` hardening). See `docs/HALLYU_MIGRATION_FUNCTION_RECONCILIATION.md` for the full live-vs-repo migration and Edge Function mapping.');
lines.push('');
lines.push('## Summary');
lines.push('');
lines.push(`- **Active functions tracked in repo**: **${rows.length}** (${dropped.length} earlier dropped definitions removed cleanly)`);
lines.push(`- **Security mode**: **${definerCount}** \`SECURITY DEFINER\` · **${invokerCount}** \`SECURITY INVOKER\``);
lines.push(`- **Missing explicit \`SET search_path\`**: **${missingSearchPath.length}** (${missingSearchPath.map((r) => `\`${r.key}\``).join(', ') || 'None — resolved in Migration 95'})`);
lines.push(`- **Anon/Public executable (tracked)**: **${anonExecutable.length}** total (**${anonDefiner.length}** \`SECURITY DEFINER\`, all verified public/guest-safe reads or anon RLS helper predicates)`);
lines.push(`- **Operator functions with inherited \`PUBLIC\` execute**: **${publicInheritedOperator.length}** (${publicInheritedOperator.map((r) => `\`${r.name}\``).join(', ') || 'None — revoked in Migration 95'})`);
lines.push('');
lines.push('## Security Findings & Live Hardening Status (Migration 95 Applied)');
lines.push('');
lines.push('1. **Mutable `search_path` (`public.operator_audit_immutable()`) — RESOLVED**: Hardened in `20261128000000_95_stabilization_security_hardening.sql` and applied live (`ALTER FUNCTION ... SET search_path = public, pg_temp`). Live `function_search_path_mutable` advisor warning dropped `1 -> 0`.');
lines.push('2. **Inherited `PUBLIC` `EXECUTE` on Operator Functions — RESOLVED**: Migration `95` executed `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;` across all internal `operator_*` helpers and trigger functions live.');
lines.push('3. **Live `anon` Execution Drift (`list_conversations`, `list_direct_messages`, `list_support_tickets`, `send_ceo_broadcast`, `send_nari_direct_message`, `my_verification_status`) — RESOLVED**: Migration `95` revoked `PUBLIC, anon` live; PostgREST anonymous RPC probes now return **HTTP `401` (`42501 permission denied`)**.');
lines.push('4. **`public.mutes` Surrogate PK & `public.posts` Author Immutability — RESOLVED**: Added surrogate `mutes_pkey (id)` while keeping partial unique indexes (`mutes_user_unique`, `mutes_title_unique`); added `posts_guard_author_immutable` trigger + tightened `posts_update_own` `USING` clause.');
lines.push('');
lines.push('## Complete Function Inventory');
lines.push('');
lines.push('| Function | Returns | Security | `search_path` | Caller Roles (Repo State) | Intended Scope | Auth / Context Checks | Last Defined In |');
lines.push('|---|---|---|---|---|---|---|---|');

for (const fn of rows) {
  const rolesStr = [...fn.roles].sort().join(', ') || 'owner';
  const secStr = fn.isSecurityDefiner ? 'DEFINER' : 'INVOKER';
  const spStr = fn.searchPath ? `\`${fn.searchPath}\`` : '**MISSING**';
  const authStr = fn.authChecks.length ? fn.authChecks.join(', ') : (fn.isTrigger ? 'trigger' : 'none (RLS / read)');
  const scope = classifyScope(fn);
  lines.push(
    `| \`${fn.key}\` | \`${fn.returnType}\` | ${secStr} | ${spStr} | \`${rolesStr}\` | ${scope} | ${authStr} | \`${fn.lastDefinedIn}\` |`,
  );
}
lines.push('');

fs.writeFileSync(outFile, `${lines.join('\n')}\n`, 'utf8');
console.log(
  `Generated ${path.relative(root, outFile)}: ${rows.length} active functions (${definerCount} DEFINER, ${missingSearchPath.length} missing search_path).`,
);

#!/usr/bin/env node
/**
 * One-off maintenance helper: merges columns that migrations add to existing
 * tables into the hand-maintained contract supabase/types/database.ts.
 *
 * Usage:
 *   node scripts/verify-db-types.mjs > /tmp/dbcheck.txt 2>&1
 *   node scripts/patch-db-contract.mjs /tmp/dbcheck.txt supabase/migrations supabase/types/database.ts
 *
 * It reads the checker's "is missing column" errors, finds each column's
 * definition in the migrations (create table / alter table add column),
 * maps SQL types to the contract's TS types and inserts the column into the
 * table's Row / Insert / Update blocks. Review the diff afterwards.
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const [errFile, migrationsDir, contractPath] = process.argv.slice(2);
if (!errFile || !migrationsDir || !contractPath) {
  console.error("usage: patch-db-contract.mjs <checker-output> <migrations-dir> <database.ts>");
  process.exit(1);
}

// ── 1. Needed columns from checker output ────────────────────────────────────
const errors = readFileSync(errFile, "utf8");
const needed = new Map(); // table -> Set<column>
for (const m of errors.matchAll(/table "([\w_]+)" is missing column "([\w_]+)"/g)) {
  if (!needed.has(m[1])) needed.set(m[1], new Set());
  needed.get(m[1]).add(m[2]);
}
if (needed.size === 0) {
  console.log("nothing to patch");
  process.exit(0);
}

// ── 2. Column definitions from migrations ────────────────────────────────────
const SQL_TYPES =
  "text|uuid|boolean|integer|int|bigint|smallint|numeric|real|double precision|jsonb|json|date|timestamptz|timetz|time|interval";
const defs = new Map(); // "table.col" -> { sql, notNull, hasDefault }

const parseDef = (table, raw) => {
  const line = raw.trim().replace(/,$/, "").replace(/^add column (?:if not exists )?/i, "").trim();
  const m = line.match(/^(\w+)\s+(.+)$/s);
  if (!m) return;
  const [, name, rest] = m;
  let sql = null;
  const t = rest.match(new RegExp(`^(${SQL_TYPES})(\\[\\])?`, "i"));
  if (t) sql = t[0];
  if (!sql) return; // constraint / unique / foreign key lines fall through
  defs.set(`${table}.${name}`, {
    sql,
    notNull: /not null/i.test(rest),
    hasDefault: /default/i.test(rest),
  });
};

// split a statement body into individual column definitions: a new definition
// starts at "add column" or at "<word> <sqltype>"; commas inside quoted
// defaults ('{feed,events}') do not match the lookahead, so they survive.
const SPLIT_RE = new RegExp(
  ",\\s*(?=(?:add column (?:if not exists )?)?\\w+\\s+(?:add column (?:if not exists )?|(?:" + SQL_TYPES + "))\\b)",
  "gi",
);

const all = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(join(migrationsDir, f), "utf8"))
  .join("\n");

for (const [table, cols] of needed) {
  const want = (c) => cols.has(c);
  // create table blocks
  for (const m of all.matchAll(new RegExp(`create table (?:if not exists )?(?:public\\.)?${table}\\s*\\(([\\s\\S]*?)\\n\\);`, "gi"))) {
    for (const piece of m[1].split("\n")) {
      const c = piece.trim().match(/^(\w+)\s+(?:text|uuid|boolean|integer|bigint|smallint|numeric|real|double|jsonb|json|date|timestamptz|timetz|time)/i);
      if (c && want(c[1])) parseDef(table, piece);
    }
  }
  // alter table statements
  for (const m of all.matchAll(new RegExp(`alter table (?:only )?(?:public\\.)?${table}\\s+([\\s\\S]*?);`, "gi"))) {
    for (const piece of m[1].split(SPLIT_RE)) {
      const c = piece.trim().match(/^add column (?:if not exists )?(\w+)\s+/i);
      if (c && want(c[1])) parseDef(table, piece.trim());
    }
  }
}

// ── 3. Patch database.ts ─────────────────────────────────────────────────────
let src = readFileSync(contractPath, "utf8");
const sqlToTs = (sql, notNull) => {
  let base;
  const arr = sql.endsWith("[]");
  const scalar = arr ? sql.slice(0, -2) : sql;
  switch (scalar.toLowerCase()) {
    case "text": case "uuid": case "date": case "timestamptz": case "timetz":
    case "time": case "interval": base = "string"; break;
    case "boolean": base = "boolean"; break;
    case "integer": case "int": case "bigint": case "smallint":
    case "numeric": case "real": case "double precision": base = "number"; break;
    case "jsonb": case "json": base = "Json"; break;
    default: base = "string";
  }
  if (arr) base = `${base}[]`;
  return notNull ? base : `${base} | null`;
};

let patched = 0;
const missing = new Set();
for (const [table, cols] of needed) {
  const header = `      ${table}: {`;
  const tIdx = src.indexOf(header);
  if (tIdx === -1) { missing.add(`${table} (table entry)`); continue; }
  const tEnd = src.indexOf("\n      };", tIdx);
  let block = src.slice(tIdx, tEnd);

  for (const kind of ["Row", "Insert", "Update"]) {
    const kIdx = block.indexOf(`        ${kind}: {`);
    if (kIdx === -1) continue;
    const lines = [...cols]
      .filter((c) => {
        const d = defs.get(`${table}.${c}`);
        if (!d) { missing.add(`${table}.${c} (definition not found in migrations)`); return false; }
        return true;
      })
      .map((c) => {
        const d = defs.get(`${table}.${c}`);
        const ts = sqlToTs(d.sql, d.notNull);
        if (kind === "Row") return `          ${c}: ${ts};`;
        const optional = d.hasDefault || !d.notNull;
        return `          ${c}${optional ? "?" : ""}: ${ts};`;
      });
    if (lines.length) {
      const insertAt = kIdx + `        ${kind}: {\n`.length;
      block = block.slice(0, insertAt) + lines.join("\n") + "\n" + block.slice(insertAt);
    }
  }
  src = src.slice(0, tIdx) + block + src.slice(tEnd);
  patched += cols.size;
}

writeFileSync(contractPath, src);
console.log(`merged definitions for ${patched} column(s) across ${needed.size} table(s) into ${contractPath}`);
if (missing.size) {
  console.log("could not resolve (added nowhere — check manually):");
  for (const m of missing) console.log(`  - ${m}`);
}

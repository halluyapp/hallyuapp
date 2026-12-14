/* eslint-env node */
const fs = require('node:fs');
const path = require('node:path');

const PLACEHOLDER_RE = /^(?:placeholder|https:\/\/placeholder\.)/i;

function parseDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) out[key] = val;
  }
  return out;
}

function sanitizeProcessEnv(rootDir = process.cwd()) {
  const dotEnv = parseDotEnv(path.join(rootDir, '.env'));
  for (const [key, value] of Object.entries(dotEnv)) {
    const current = (process.env[key] || '').trim();
    if (!current || PLACEHOLDER_RE.test(current)) {
      if (value) process.env[key] = value;
    }
  }

  for (const [key, val] of Object.entries(process.env)) {
    if (key.startsWith('EXPO_PUBLIC_') && typeof val === 'string' && PLACEHOLDER_RE.test(val.trim())) {
      delete process.env[key];
    }
  }

  const basePath = (process.env.EXPO_PUBLIC_BASE_PATH || '').trim();
  if (basePath && !basePath.startsWith('/')) {
    delete process.env.EXPO_PUBLIC_BASE_PATH;
  }
}

sanitizeProcessEnv(path.resolve(__dirname, '..'));

module.exports = { sanitizeProcessEnv };

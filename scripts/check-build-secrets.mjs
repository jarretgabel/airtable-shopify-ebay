import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { PUBLIC_ENV_KEYS } from './public-env-keys.mjs';

const ENV_FILES = ['.env', '.env.local', '.env.production', '.env.production.local'];
const SECRET_NAME = /SECRET|TOKEN|PASSWORD|API_KEY|ACCESS_KEY|PRIVATE_KEY|DATABASE_URL/i;
const PLACEHOLDER = /^your[-_]|x{8,}/i;
const MIN_SECRET_LENGTH = 12;

const CREDENTIAL_PATTERNS = [
  ['Shopify credential', /\bshp(?:at|ss|ca|pa)_[a-f0-9]{32}/i],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,})/],
  ['Google client secret', /\bGOCSPX-[\w-]{20,}/],
  ['Google access token', /\bya29\.[\w-]{20,}/],
  ['Google refresh token', /\b1\/\/0[\w-]{30,}/],
  ['eBay production secret', /\bPRD-[a-f0-9]{12}-[a-f0-9-]{12,}/i],
  ['eBay token', /v(?:\^|%5E)1\.1(?:#|%23)i(?:\^|%5E)1/i],
  ['Airtable token', /\bpat[A-Za-z0-9]{14}\.[a-f0-9]{64}/],
  ['OpenAI or Anthropic key', /\bsk-(?:proj|ant|svcacct)-[\w-]{20,}/],
  ['AWS access key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

/** Secret values set on this computer, by name. */
export function collectSecrets(env) {
  return Object.entries(env).filter(([name, value]) => SECRET_NAME.test(name)
    && !PUBLIC_ENV_KEYS.includes(name)
    && typeof value === 'string'
    && value.trim().length >= MIN_SECRET_LENGTH
    && !PLACEHOLDER.test(value.trim()));
}

/** Names what was found, never the value, so logs stay safe to share. */
export function findSecrets(text, secrets) {
  const found = new Set();
  for (const [name, value] of secrets) {
    if (text.includes(value.trim())) found.add(name);
  }
  for (const [label, pattern] of CREDENTIAL_PATTERNS) {
    if (pattern.test(text)) found.add(label);
  }
  // A VITE_* setting compiled into the bundle looks like VITE_NAME:`value`.
  for (const [, name] of text.matchAll(/\b(VITE_[A-Z0-9_]+)["']?\s*:\s*[`"'][^`"']/g)) {
    if (!PUBLIC_ENV_KEYS.includes(name)) found.add(name);
  }
  return [...found];
}

function readLocalEnv(root) {
  const env = {};
  for (const file of ENV_FILES) {
    const filePath = path.join(root, file);
    if (existsSync(filePath)) Object.assign(env, parseEnv(readFileSync(filePath, 'utf8')));
  }
  return { ...env, ...process.env };
}

export function checkBuild(distDir, env) {
  const secrets = collectSecrets(env);
  return readdirSync(distDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .flatMap((entry) => {
      const filePath = path.join(entry.parentPath, entry.name);
      return findSecrets(readFileSync(filePath, 'latin1'), secrets)
        .map((name) => `${path.relative(distDir, filePath)}: ${name}`);
    });
}

function main() {
  const root = process.cwd();
  const distDir = path.join(root, 'dist');
  if (!existsSync(distDir)) throw new Error('No dist/ folder to check. Run the build first.');

  const problems = checkBuild(distDir, readLocalEnv(root));
  if (problems.length > 0) {
    console.error('[build-secrets] STOP: dist/ contains credentials. Do not upload it.');
    for (const problem of problems) console.error(`[build-secrets] ${problem}`);
    process.exit(1);
  }
  console.log('Checked dist/: no credentials found.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
// @ts-expect-error plain script module without types
import { checkBuild, collectSecrets, findSecrets } from '../../../../scripts/check-build-secrets.mjs';
// @ts-expect-error plain script module without types
import { PUBLIC_ENV_KEYS } from '../../../../scripts/public-env-keys.mjs';

const fakeSecret = 'not-a-real-secret-123';

test('collects secret settings but not public, short or placeholder ones', () => {
  const names = collectSecrets({
    VITE_SHOPIFY_CLIENT_SECRET: fakeSecret,
    DATABASE_URL: 'postgres://user:pass@host/db',
    VITE_SHOPIFY_STORE_DOMAIN: 'store.myshopify.com',
    VITE_EBAY_CLIENT_SECRET: 'your-ebay-client-secret',
    JOTFORM_API_KEY: '',
  }).map(([name]: [string, string]) => name);
  assert.deepEqual(names, ['VITE_SHOPIFY_CLIENT_SECRET', 'DATABASE_URL']);
});

test('finds a local secret by value and reports only its name', () => {
  assert.deepEqual(findSecrets(`const a="${fakeSecret}"`, [['MY_TOKEN', fakeSecret]]), ['MY_TOKEN']);
});

test('finds known credential formats that are not set on this computer', () => {
  assert.deepEqual(findSecrets(`x="${'shpat_'}${'a1'.repeat(16)}"`, []), ['Shopify credential']);
  assert.deepEqual(findSecrets(`x="${'ghp_'}${'a'.repeat(36)}"`, []), ['GitHub token']);
});

test('flags a compiled-in setting that is not on the public list', () => {
  assert.deepEqual(findSecrets('{VITE_EBAY_RU_NAME:`abc`,VITE_JOTFORM_FORM_ID:`1`}', []), ['VITE_EBAY_RU_NAME']);
  assert.deepEqual(findSecrets('throw Error("Missing VITE_EBAY_RU_NAME")', []), []);
});

test('checks every file in the build, including subfolders', () => {
  const dist = mkdtempSync(path.join(tmpdir(), 'build-secrets-'));
  try {
    mkdirSync(path.join(dist, 'assets'));
    writeFileSync(path.join(dist, 'index.html'), '<html></html>');
    writeFileSync(path.join(dist, 'assets', 'http.js'), `a="${fakeSecret}"`);
    assert.deepEqual(checkBuild(dist, { API_TOKEN: fakeSecret }), [`${path.join('assets', 'http.js')}: API_TOKEN`]);
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
});

test('the public list has no secret-looking names', () => {
  assert.deepEqual(PUBLIC_ENV_KEYS.filter((key: string) => /SECRET|TOKEN|PASSWORD|API_KEY/.test(key)), []);
});

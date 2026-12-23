import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyToken } from '../../../../../../aws/src/providers/auth/tokens.js';

const SECRET = 'test-secret-for-auth-tests';
process.env.APP_AUTH_TOKEN_SECRET = process.env.APP_AUTH_TOKEN_SECRET || SECRET;

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

test('verifyToken reads sourceRecordId from a token issued under the old airtableRecordId key', () => {
  // Simulates a session token signed before the sourceRecordId rename, which real
  // users may still be carrying (session tokens live up to 14 days).
  const legacyPayload = {
    kind: 'session',
    userId: 'u-dev',
    airtableRecordId: 'rec-dev',
    name: 'Devon Developer',
    email: 'developer@example.com',
    role: 'developer',
    allowedPages: ['dashboard'],
    mustChangePassword: false,
    exp: Date.now() + 1000 * 60 * 60,
  };

  const encodedPayload = toBase64Url(JSON.stringify(legacyPayload));
  const signature = toBase64Url(crypto.createHmac('sha256', process.env.APP_AUTH_TOKEN_SECRET!).update(encodedPayload).digest());
  const legacyToken = `${encodedPayload}.${signature}`;

  const payload = verifyToken(legacyToken, 'session');

  assert.equal(payload.sourceRecordId, 'rec-dev');
});

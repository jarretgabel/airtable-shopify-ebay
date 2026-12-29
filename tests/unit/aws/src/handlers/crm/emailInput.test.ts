import assert from 'node:assert/strict';
import test from 'node:test';
import { describeEmail, ownAddressCheck, type IncomingEmail } from '../../../../../../aws/src/db/crmEmailSync.js';
import { parseEmailThreadChanges } from '../../../../../../aws/src/handlers/crm/emailInput.js';

const ID = '11111111-1111-4111-8111-111111111111';

test('a conversation change names at least one thing, of the right kind', () => {
  assert.deepEqual(parseEmailThreadChanges({ archived: true, other: 1 }), { archived: true, unread: undefined, dealId: undefined });
  assert.equal(parseEmailThreadChanges({ dealId: null }).dealId, null);
  assert.equal(parseEmailThreadChanges({ dealId: ID }).dealId, ID);
  assert.throws(() => parseEmailThreadChanges({}), /Nothing to change/);
  assert.throws(() => parseEmailThreadChanges({ unread: 'yes' }), /unread must be true or false/);
  assert.throws(() => parseEmailThreadChanges({ dealId: 'nope' }), /dealId is not valid/);
});

test('coworkers count as us, but not everyone on a public mail service', () => {
  const isOurs = ownAddressCheck(['Shop@Ours.com', 'shop@gmail.com']);
  assert.deepEqual(['ed@ours.com', 'SHOP@gmail.com', 'ann@gmail.com', 'ann@notours.com'].map(isOurs), [true, true, false, false]);
});

test('finds the customer whoever wrote, including through a contact form', () => {
  const isOurs = ownAddressCheck(['shop@ours.com']);
  const at = (address: string) => ({ name: null, address });
  const email = (extra: Partial<IncomingEmail>): IncomingEmail => ({
    externalId: 'm', threadExternalId: 't', subject: null, snippet: null, from: at('ann@x.com'), replyTo: null, to: [at('shop@ours.com')], cc: [], sent: false,
    unread: true, sentAt: '2026-12-20T10:00:00Z', body: null, attachments: [], ...extra,
  });
  const read = (extra: Partial<IncomingEmail>) => { const { direction, person } = describeEmail(email(extra), isOurs); return [direction, person?.address]; };
  assert.deepEqual(read({}), ['in', 'ann@x.com']);
  assert.deepEqual(read({ from: at('forms@ours.com'), replyTo: at('ann@x.com') }), ['in', 'ann@x.com']);
  assert.deepEqual(read({ from: at('shop@ours.com'), sent: true, to: [at('ed@ours.com')], cc: [at('ann@x.com')] }), ['out', 'ann@x.com']);
  assert.deepEqual(read({ from: at('ed@ours.com'), to: [at('ann@x.com')] }), ['out', 'ann@x.com']);
  assert.deepEqual(read({ from: at('ed@ours.com') }), ['out', undefined]);
});

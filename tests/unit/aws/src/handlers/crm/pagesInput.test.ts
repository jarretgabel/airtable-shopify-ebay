import assert from 'node:assert/strict';
import test from 'node:test';
import { parseReply, parseReviewRequest, parseVendor, parseWant, parseWantChanges } from '../../../../../../aws/src/handlers/crm/pagesInput.js';

test('a saved reply needs a name, a known category and some text', () => {
  const reply = { title: ' Do you ship? ', category: 'shipping', subject: '', body: 'Yes' };
  assert.deepEqual(parseReply(reply), { input: { title: 'Do you ship?', category: 'shipping', subject: '', body: 'Yes', removed: false }, starterKey: null });
  assert.equal(parseReply({ ...reply, starterKey: 'shipping', removed: true }).input.removed, true);
  assert.throws(() => parseReply({ ...reply, category: 'other' }), /category/);
  assert.throws(() => parseReply({ ...reply, body: ' ' }), /body is required/);
  assert.throws(() => parseReply({ ...reply, body: 'x'.repeat(4001) }), /too long/);
  assert.throws(() => parseReply({ ...reply, starterKey: 'No Spaces' }), /starterKey/);
});

test('a want is for a contact, or a person who can be reached', () => {
  const contactId = '11111111-1111-4111-8111-111111111111';
  assert.deepEqual(parseWant({ contactId, personName: 'ignored', brand: 'Rotel' }).personName, null);
  assert.equal(parseWant({ personName: 'Bob', email: 'Bob@X.com', brand: 'Rotel', maxPriceCents: 0 }).email, 'bob@x.com');
  assert.throws(() => parseWant({ personName: 'Bob', brand: 'Rotel' }), /phone number or an email/);
  assert.throws(() => parseWant({ brand: 'Rotel', phone: '555' }), /personName is required/);
  assert.throws(() => parseWant({ contactId: 'x', brand: 'Rotel' }), /contactId/);
  assert.throws(() => parseWant({ contactId, brand: 'Rotel', maxPriceCents: 1.5 }), /cents/);
  assert.deepEqual(parseWantChanges({ status: 'told' }), { status: 'told' });
  assert.throws(() => parseWantChanges({ status: 'gone' }), /status/);
  assert.throws(() => parseWantChanges({}), /Nothing to save/);
});

test('a review request is kept by lower-case email', () => {
  assert.deepEqual(parseReviewRequest({ email: ' Ann@X.com', asked: true }), { email: 'ann@x.com', personName: null, item: null, asked: true });
  assert.throws(() => parseReviewRequest({ asked: true }), /email is required/);
  assert.throws(() => parseReviewRequest({ email: 'a@x.com' }), /true or false/);
});

test('a vendor needs a name and kind, and keeps each brand once', () => {
  assert.deepEqual(parseVendor({ name: 'Sound Co', kind: 'service', brands: ['Rotel', 'rotel ', 'NAD'] }).brands, ['rotel', 'NAD']);
  assert.throws(() => parseVendor({ name: 'Sound Co', kind: 'shop' }), /kind/);
  assert.throws(() => parseVendor({ name: '', kind: 'service' }), /name is required/);
  assert.throws(() => parseVendor({ name: 'Sound Co', kind: 'service', website: 'not a site' }), /web address/);
});

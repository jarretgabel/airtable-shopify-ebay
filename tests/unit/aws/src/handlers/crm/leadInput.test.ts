import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHandLead, parseInteraction, parseLeadChanges, parseOptions } from '../../../../../../aws/src/handlers/crm/leadInput.js';

const hand = { title: 'McIntosh MC275', personName: 'Ann', email: ' Ann@X.com ', source: 'Phone' };

test('an unqualified lead needs a reason, and only a deal can convert one', () => {
  assert.throws(() => parseLeadChanges({ status: 'unqualified' }), /reason is required/);
  assert.throws(() => parseLeadChanges({ status: 'converted' }), /not supported/);
  assert.throws(() => parseLeadChanges({ reason: 'Spam' }), /needs a status/);
  assert.throws(() => parseLeadChanges({}), /Nothing to save/);
  assert.deepEqual(parseLeadChanges({ status: 'unqualified', reason: 'Spam', owner: null }), { status: 'unqualified', reason: 'Spam', owner: null });
});

test('a lead added by hand needs a way to reach the person', () => {
  assert.equal(parseHandLead(hand).email, 'ann@x.com');
  assert.throws(() => parseHandLead({ ...hand, email: '' }), /phone number or an email/);
  assert.throws(() => parseHandLead({ ...hand, email: 'nope' }), /not a valid email/);
});

test('editing a hand-added lead checks the same fields as adding one', () => {
  assert.equal(parseLeadChanges({ details: hand }).details?.email, 'ann@x.com');
  assert.throws(() => parseLeadChanges({ details: { ...hand, title: '' } }), /title is required/);
  assert.throws(() => parseLeadChanges({ details: 'x' }), /must be an object/);
});

test('notes keep each mention once', () => {
  assert.deepEqual(parseInteraction({ summary: 'Call back', important: true, mentions: ['A@x.com', 'a@x.com'] }), { kind: 'note', summary: 'Call back', important: true, mentions: ['a@x.com'] });
  assert.throws(() => parseInteraction({ summary: 'x', mentions: 'a@x.com' }), /must be a list/);
  assert.throws(() => parseInteraction({ summary: 'x', important: 'yes' }), /true or false/);
});

test('settings lists reject repeats, unknown lists and bad timings', () => {
  assert.throws(() => parseOptions('colors', { entries: [{ value: 'x' }] }), /not supported/);
  assert.throws(() => parseOptions('source', { entries: [] }), /1 to 100/);
  assert.throws(() => parseOptions('source', { entries: [{ value: 'Phone' }, { value: 'phone' }] }), /the same/);
  assert.throws(() => parseOptions('deal-stage', { entries: [{ value: 'quote-sent', followUpDays: 0 }] }), /1 to 365/);
  assert.throws(() => parseOptions('deal-stage', { entries: [{ value: 'won', followUpDays: 7 }] }), /no follow-up timing/);
  assert.deepEqual(parseOptions('deal-stage', { entries: [{ value: 'quote-sent', followUpDays: 7 }] }).entries, [{ value: 'quote-sent', followUpDays: 7 }]);
});

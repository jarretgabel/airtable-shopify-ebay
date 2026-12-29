import assert from 'node:assert/strict';
import test from 'node:test';
import { parseInquiry, parseInquiryChanges, parsePickup, parsePickupChanges, parseTradeIn } from '../../../../../../aws/src/handlers/crm/deskInput.js';

const ID = '11111111-1111-4111-8111-111111111111';
const pickup = { personName: ' Pat ', address: '1 Main St', items: '2 speakers' };
const trade = { contactId: ID, tradingIn: 'Amp', stage: 'requested' };
const question = { channel: 'phone', fromName: 'Pat', message: 'Is it still here?' };

test('a pickup needs a person, an address and what to collect', () => {
  assert.deepEqual(parsePickup({ ...pickup, day: '2026-12-30' }), { contactId: null, personName: 'Pat', phone: null, address: '1 Main St', day: '2026-12-30', window: null, items: '2 speakers', crew: null, notes: null });
  assert.throws(() => parsePickup({ ...pickup, personName: ' ' }), /personName is required/);
  assert.throws(() => parsePickup({ ...pickup, contactId: 'nope' }), /contactId is not valid/);
  assert.throws(() => parsePickup({ ...pickup, address: '' }), /address is required/);
});

test('a day has to be a real date', () => {
  assert.throws(() => parsePickup({ ...pickup, day: '2026-02-30' }), /day is not a valid date/);
  assert.throws(() => parsePickup({ ...pickup, day: '12/30/2026' }), /day is not a valid date/);
});

test('a pickup change needs something to save', () => {
  assert.deepEqual(parsePickupChanges({ status: 'done' }), { status: 'done' });
  assert.throws(() => parsePickupChanges({}), /Nothing to save/);
  assert.throws(() => parsePickupChanges({ status: 'scheduled' }), /not supported/);
  assert.throws(() => parsePickupChanges({ details: 'x' }), /must be an object/);
});

test('an offer is needed once one is made, in whole cents', () => {
  assert.equal(parseTradeIn(trade).offerCents, null);
  assert.equal(parseTradeIn({ ...trade, stage: 'offered', offerCents: 0 }).offerCents, 0);
  assert.throws(() => parseTradeIn({ ...trade, stage: 'offered' }), /needs an offer/);
  assert.throws(() => parseTradeIn({ ...trade, offerCents: 10.5 }), /not a valid amount/);
  assert.throws(() => parseTradeIn({ ...trade, stage: 'sold' }), /stage is not supported/);
});

test('a question needs a sender and a message', () => {
  assert.equal(parseInquiry({ ...question, fromEmail: ' Pat@X.com ' }).fromEmail, 'pat@x.com');
  assert.throws(() => parseInquiry({ ...question, fromName: '' }), /name, email or phone/);
  assert.throws(() => parseInquiry({ ...question, fromEmail: 'pat' }), /not a valid email/);
  assert.throws(() => parseInquiry({ ...question, channel: 'fax' }), /channel is not supported/);
});

test('a question change is a status, an owner or both', () => {
  assert.deepEqual(parseInquiryChanges({ status: 'answered' }), { status: 'answered' });
  assert.deepEqual(parseInquiryChanges({ owner: ' Ed@X.com ' }), { owner: 'ed@x.com' });
  assert.deepEqual(parseInquiryChanges({ owner: null }), { owner: null });
  assert.throws(() => parseInquiryChanges({ status: 'done' }), /not supported/);
  assert.throws(() => parseInquiryChanges({ owner: 'Ed' }), /not a valid email/);
  assert.throws(() => parseInquiryChanges({}), /Nothing to save/);
});

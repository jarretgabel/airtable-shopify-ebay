import assert from 'node:assert/strict';
import test from 'node:test';
import type { CrmDeal } from '../../../../../../aws/src/db/crmDeals.js';
import { parseDealChanges, parseNewDeal } from '../../../../../../aws/src/handlers/crm/dealInput.js';

const deal = { track: 'buy', stage: 'potential', title: 'MC275', personName: 'Ann' };
const saved = { track: 'buy', stage: 'lost', closeReason: 'Offer too low' } as CrmDeal;

test('a new deal needs a title, a person and a stage on its track', () => {
  const parsed = parseNewDeal({ ...deal, email: ' Ann@X.com ', itemRecordIds: ['rec1', 'rec1'], leadKey: '1001', expectedOn: '' });
  assert.equal(parsed.leadKey, '1001');
  assert.deepEqual([parsed.deal.email, parsed.deal.itemRecordIds, parsed.deal.expectedOn, parsed.deal.valueCents], ['ann@x.com', ['rec1'], null, null]);
  assert.throws(() => parseNewDeal({ ...deal, title: ' ' }), /title is required/);
  assert.throws(() => parseNewDeal({ ...deal, personName: '' }), /who the deal is with/);
  assert.throws(() => parseNewDeal({ ...deal, stage: 'quoted' }), /not on this track/);
  assert.throws(() => parseNewDeal({ ...deal, track: 'rent' }), /buy or sell/);
});

test('money is whole cents, dates are real days, and ids and owners are checked', () => {
  assert.throws(() => parseNewDeal({ ...deal, valueCents: 12.5 }), /whole number of cents/);
  assert.throws(() => parseNewDeal({ ...deal, valueCents: 3_000_000_000 }), /whole number of cents/);
  assert.throws(() => parseNewDeal({ ...deal, expectedOn: '2026-02-30' }), /not a valid date/);
  assert.throws(() => parseNewDeal({ ...deal, contactId: 'x' }), /contactId is not valid/);
  assert.throws(() => parseNewDeal({ ...deal, owner: 'Ed' }), /not a valid email/);
});

test('closing without a sale needs a reason each time', () => {
  assert.throws(() => parseNewDeal({ ...deal, stage: 'lost' }), /closeReason is required/);
  assert.equal(parseNewDeal({ ...deal, stage: 'won', closeReason: 'Other' }).deal.closeReason, null);
  assert.deepEqual(parseDealChanges({ title: 'New title' }, saved), { title: 'New title' });
  assert.throws(() => parseDealChanges({ stage: 'unqualified' }, saved), /closeReason is required/);
  assert.throws(() => parseDealChanges({ closeReason: null }, saved), /closeReason is required/);
  assert.deepEqual(parseDealChanges({ stage: 'quote-sent' }, saved), { stage: 'quote-sent' });
});

test('an edit is checked against the saved deal, and must change something', () => {
  assert.throws(() => parseDealChanges({ track: 'sell' }, { ...saved, stage: 'potential' }), /not on this track/);
  assert.throws(() => parseDealChanges({}, saved), /Nothing to save/);
});

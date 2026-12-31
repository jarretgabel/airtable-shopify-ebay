import assert from 'node:assert/strict';
import test from 'node:test';
import { leadHash } from '../../../../../../aws/src/handlers/crm/triageLeads.js';
import type { TriageLead } from '../../../../../../aws/src/providers/ai/leadTriage.js';

const lead = (make: string): TriageLead => ({
  region: 'Florida', sellerDetails: [],
  items: [{ make, model: 'X', condition: null, issues: null, included: null, originalBox: null, originalOwner: null, smoke: null }],
});

test('a lead is checked again when its gear or the instructions change, and not otherwise', () => {
  assert.equal(leadHash(lead('Onkyo')), leadHash(lead('Onkyo')));
  assert.notEqual(leadHash(lead('Onkyo')), leadHash(lead('McIntosh')));
  assert.notEqual(leadHash(lead('Onkyo')), leadHash(lead('Onkyo'), 'new instructions'));
});

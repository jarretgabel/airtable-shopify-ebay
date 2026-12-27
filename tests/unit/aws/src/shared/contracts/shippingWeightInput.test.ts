import assert from 'node:assert/strict';
import test from 'node:test';
import { getShippingWeightInputError } from '../../../../../../aws/src/shared/contracts/shippingWeightInput.js';
import { parseShopifyShippingWeight } from '../../../../../../aws/src/shared/contracts/shopifyShippingWeight.js';

test('accepts blank or one plain weight in pounds, all of which Shopify can read', () => {
  assert.equal(getShippingWeightInputError(''), null);
  assert.equal(getShippingWeightInputError(undefined), null);
  for (const value of ['22', '22 lbs', '22lb', ' 12.5 LBS ', '90 pounds']) {
    assert.equal(getShippingWeightInputError(value), null, value);
    assert.doesNotThrow(() => parseShopifyShippingWeight(value, '', 'lb'), value);
  }
});

test('rejects per-piece, multi-box and non-pound weights and repeats what was typed', () => {
  for (const value of ['45 lbs each', '300lbs ea', '60 & 45 lbs', '48, 43, 20 lbs', '2 @ 45 lbs', 'totaling 250 lbs', '20 kg', '-5 lbs']) {
    assert.ok(getShippingWeightInputError(value)?.includes(`"${value}"`), value);
  }
});

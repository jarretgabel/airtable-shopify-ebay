import { describe, expect, it } from 'vitest';
import { getUsedGearOperationalPage, resolveUsedGearOperationalPath } from '@/services/usedGearOperationalRouting';

describe('resolveUsedGearOperationalPath', () => {
  it.each([
    'Pending Review',
    'Accepted - Awaiting Arrival',
    'Accepted - Arrived, Awaiting SKU',
    'Accepted - Arrived, Awaiting Missing Item',
    'Unqualified',
  ])('opens a %s item on the intake form', (status) => {
    expect(resolveUsedGearOperationalPath('rec 1', { 'Workflow Status': status })).toBe('/manual-intake/rec%201');
  });

  it('opens an item with a Trash Status on the intake form', () => {
    expect(resolveUsedGearOperationalPath('rec-1', { 'Workflow Status': 'Pending Review', 'Trash Status': 'Restored' })).toBe('/manual-intake/rec-1');
  });

  it('keeps later stages on their own pages', () => {
    expect(resolveUsedGearOperationalPath('rec-1', { 'Workflow Status': 'Testing In Progress' })).toBe('/testing/rec-1');
    expect(resolveUsedGearOperationalPath('rec-1', { 'Workflow Status': 'Shipped' })).toBe('/sold-ready/rec-1');
  });
});

describe('getUsedGearOperationalPage', () => {
  it('names the intake form page for intake paths', () => {
    expect(getUsedGearOperationalPage('/manual-intake/rec-1')).toBe('manual-intake');
    expect(getUsedGearOperationalPage('/testing/rec-1')).toBe('testing');
  });
});

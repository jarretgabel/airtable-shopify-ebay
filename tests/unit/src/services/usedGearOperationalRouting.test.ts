import { describe, expect, it } from 'vitest';
import { getUsedGearOperationalPage, resolveUsedGearOperationalPath } from '@/services/usedGearOperationalRouting';

describe('resolveUsedGearOperationalPath', () => {
  it.each(['Pending Review', 'Unqualified'])('opens a %s item on its intake form under Quote Requests', (status) => {
    expect(resolveUsedGearOperationalPath('rec 1', { 'Workflow Status': status })).toBe('/quote-requests/rec%201');
  });

  it.each([
    'Accepted - Awaiting Arrival',
    'Accepted - Arrived, Awaiting SKU',
    'Accepted - Arrived, Awaiting Missing Item',
  ])('opens a %s item on its intake form under Parking Lot', (status) => {
    expect(resolveUsedGearOperationalPath('rec 1', { 'Workflow Status': status })).toBe('/manual-intake/rec%201');
  });

  it('keeps an accepted item under Parking Lot even with an old Trash Status', () => {
    expect(resolveUsedGearOperationalPath('rec-1', { 'Workflow Status': 'Accepted - Awaiting Arrival', 'Trash Status': 'Restored' })).toBe('/manual-intake/rec-1');
  });

  it('keeps later stages on their own pages', () => {
    expect(resolveUsedGearOperationalPath('rec-1', { 'Workflow Status': 'Testing In Progress' })).toBe('/testing/rec-1');
    expect(resolveUsedGearOperationalPath('rec-1', { 'Workflow Status': 'Shipped' })).toBe('/sold-ready/rec-1');
  });
});

describe('getUsedGearOperationalPage', () => {
  it('names the intake form page for intake paths', () => {
    expect(getUsedGearOperationalPage('/manual-intake/rec-1')).toBe('manual-intake');
    expect(getUsedGearOperationalPage('/quote-requests/rec-1')).toBe('jotform');
    expect(getUsedGearOperationalPage('/testing/rec-1')).toBe('testing');
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AirtableRecord } from '@/types/airtable';

vi.mock('@/services/app-api/airtable', () => ({ updateConfiguredRecord: vi.fn() }));
vi.mock('@/services/usedGearQueue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/usedGearQueue')>()),
  loadUsedGearOperationalRecordContext: vi.fn(),
}));

import { updateConfiguredRecord } from '@/services/app-api/airtable';
import { loadUsedGearOperationalRecordContext } from '@/services/usedGearQueue';
import { loadPickupSetPricing, parsePickupSetAmount, savePickupSetPricing } from '@/services/usedGearPickupSetPricing';

const record = (id: string, fields: Record<string, unknown>): AirtableRecord => ({ id, createdTime: '', fields });

describe('usedGearPickupSetPricing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads an item on its own with no pickup set', async () => {
    vi.mocked(loadUsedGearOperationalRecordContext).mockResolvedValue({
      record: record('rec1', { Make: 'McIntosh', Model: 'MC252', 'Offer Amount': 400 }),
      group: null,
    });

    const pricing = await loadPickupSetPricing('rec1');

    expect(pricing.pickUpId).toBeNull();
    expect(pricing.allocationMode).toBe('Equal Split');
    expect(pricing.items).toEqual([expect.objectContaining({ recordId: 'rec1', offerAmount: '400', paidAmount: '' })]);
  });

  it('loads the whole set, this item first, with the set-level fields from this item', async () => {
    const self = record('rec2', { 'Pick Up ID': 'PU-9', 'Confirmed Grand Total': 1000, 'Allocation Mode': 'Manual Override', 'Allocation Notes': 'Amp worth more' });
    vi.mocked(loadUsedGearOperationalRecordContext).mockResolvedValue({
      record: self,
      group: { id: 'PU-9', key: 'PU-9', label: 'PU-9', description: 'Pickup group', records: [record('rec1', { 'Pick Up ID': 'PU-9' }), self] },
    });

    const pricing = await loadPickupSetPricing('rec2');

    expect(pricing.pickUpId).toBe('PU-9');
    expect(pricing.confirmedGrandTotal).toBe('1000');
    expect(pricing.allocationMode).toBe('Manual Override');
    expect(pricing.items.map((item) => item.recordId)).toEqual(['rec2', 'rec1']);
  });

  it('splits a grand total evenly into each offer with Equal Split', async () => {
    await savePickupSetPricing({
      confirmedGrandTotal: '$1,000',
      allocationMode: 'Equal Split',
      allocationNotes: '',
      items: [{ recordId: 'rec1', offerAmount: '1', paidAmount: '' }, { recordId: 'rec2', offerAmount: '', paidAmount: '450' }],
    });

    expect(updateConfiguredRecord).toHaveBeenNthCalledWith(1, 'used-gear-workflow', 'rec1', expect.objectContaining({
      'Offer Amount': 500, 'Paid Amount': null, 'Confirmed Grand Total': 1000, 'Allocation Mode': 'Equal Split',
    }), { typecast: true });
    expect(updateConfiguredRecord).toHaveBeenNthCalledWith(2, 'used-gear-workflow', 'rec2', expect.objectContaining({
      'Offer Amount': 500, 'Paid Amount': 450,
    }), { typecast: true });
  });

  it('keeps typed offers with Manual Override and never touches status or Pick Up ID', async () => {
    await savePickupSetPricing({
      confirmedGrandTotal: '',
      allocationMode: 'Manual Override',
      allocationNotes: 'ignored without a total',
      items: [{ recordId: 'rec1', offerAmount: '300', paidAmount: '' }],
    });

    const fields = vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2] ?? {};
    expect(fields).toEqual({ 'Offer Amount': 300, 'Paid Amount': null, 'Confirmed Grand Total': null, 'Allocation Mode': null, 'Allocation Notes': null });
  });

  it('parses typed amounts and treats blanks and text as empty', () => {
    expect(parsePickupSetAmount(' 1,250.50 ')).toBe(1250.5);
    expect(parsePickupSetAmount('')).toBeNull();
    expect(parsePickupSetAmount('abc')).toBeNull();
  });
});

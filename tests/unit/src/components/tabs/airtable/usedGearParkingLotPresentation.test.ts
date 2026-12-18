import { describe, expect, it } from 'vitest';
import {
  getParkingLotEffectiveStatus,
  getParkingLotStatusLabel,
  getParkingLotGroupSubmittedBy,
  getParkingLotSubmittedBy,
} from '@/components/tabs/airtable/usedGearParkingLotPresentation';

describe('usedGearParkingLotPresentation', () => {
  it('derives an arrival-stage status from accepted markers when workflow status is stale', () => {
    const record = {
      id: 'rec-stale-accepted',
      createdTime: '2026-05-10T00:00:00.000Z',
      fields: {
        'Workflow Status': 'Pending Review',
        'Qualification Complete': true,
        'Accepted At': '2026-05-10T10:00:00.000Z',
        'Accepted By': 'Taylor Reviewer',
        'Arrival Date': '2026-05-10',
      },
    };

    expect(getParkingLotEffectiveStatus(record)).toBe('Accepted - Arrived, Awaiting SKU');
    expect(getParkingLotStatusLabel(record)).toBe('Accepted - Arrived, Awaiting SKU');
  });
  it('reads the seller name from Acquired From, first non-empty for a batch', () => {
    const a = { id: 'a', createdTime: '', fields: {} };
    const b = { id: 'b', createdTime: '', fields: { 'Acquired From': '  Pat Seller ' } };
    expect(getParkingLotSubmittedBy(a)).toBe('');
    expect(getParkingLotGroupSubmittedBy([a, b])).toBe('Pat Seller');
  });
});
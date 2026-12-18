import { describe, expect, it } from 'vitest';
import { isTrashPastHideWindow } from '@/services/usedGearTrashAge';
import type { AirtableRecord } from '@/types/airtable';

const NOW = Date.parse('2026-12-18T12:00:00.000Z');
const record = (trashedAt?: unknown): AirtableRecord => ({
  id: 'rec', createdTime: '2025-01-01T00:00:00.000Z',
  fields: trashedAt === undefined ? {} : { 'Workflow Status Changed At': trashedAt },
});

describe('isTrashPastHideWindow', () => {
  it('is true only once an item has been in Trash more than 90 days', () => {
    expect(isTrashPastHideWindow(record('2026-09-18T11:00:00.000Z'), NOW)).toBe(true);
    expect(isTrashPastHideWindow(record('2026-09-19T12:00:00.000Z'), NOW)).toBe(false);
    expect(isTrashPastHideWindow(record('2026-12-17T00:00:00.000Z'), NOW)).toBe(false);
  });

  it('keeps items with no recorded Trash date visible, even when the record itself is old', () => {
    expect(isTrashPastHideWindow(record(), NOW)).toBe(false);
    expect(isTrashPastHideWindow(record('not a date'), NOW)).toBe(false);
    expect(isTrashPastHideWindow(record(123), NOW)).toBe(false);
  });
});

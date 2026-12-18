import { describe, expect, it } from 'vitest';
import { buildManualIntakeAcceptanceFields, canAcceptFromManualIntake } from '@/services/manualIntakeAcceptance';

const NOW = '2026-12-18T15:00:00.000Z';
const build = (overrides: Partial<Parameters<typeof buildManualIntakeAcceptanceFields>[0]> = {}) => buildManualIntakeAcceptanceFields({
  sku: '12500',
  arrivalDate: '2026-12-18',
  currentFields: { 'Workflow Status': 'Pending Review' },
  userName: 'Adam',
  nowIso: NOW,
  ...overrides,
});

describe('manualIntakeAcceptance', () => {
  it('accepts a Parking Lot item with a SKU and moves it to Testing', () => {
    expect(build()).toEqual({
      SKU: '12500',
      'Arrival Date': '2026-12-18',
      'Qualification Complete': true,
      'Accepted By': 'Adam',
      'Accepted At': NOW,
      'Trash Status': null,
      'Unqualified Reason': null,
      'Workflow Status': 'Testing In Progress',
    });
  });

  it('keeps the first acceptance when the item was already accepted', () => {
    const fields = build({ currentFields: { 'Workflow Status': 'Accepted - Arrived, Awaiting SKU', 'Accepted At': '2026-12-01T00:00:00.000Z' } });
    expect(fields).not.toHaveProperty('Accepted By');
    expect(fields).not.toHaveProperty('Accepted At');
    expect(fields['Workflow Status']).toBe('Testing In Progress');
  });

  it('changes nothing without a SKU', () => {
    expect(build({ sku: '  ' })).toEqual({});
  });

  it('requires an Arrival Date with a SKU', () => {
    expect(() => build({ arrivalDate: '' })).toThrow('Arrival Date is required when a SKU is entered.');
  });

  it.each([
    ['a new item', {}, true],
    ['Pending Review', { 'Workflow Status': 'Pending Review' }, true],
    ['Awaiting Arrival', { 'Workflow Status': 'Accepted - Awaiting Arrival' }, true],
    ['Awaiting Missing Item', { 'Workflow Status': 'Accepted - Arrived, Awaiting Missing Item' }, false],
    ['Testing', { 'Workflow Status': 'Testing In Progress' }, false],
  ])('decides whether a SKU can accept %s', (_label, currentFields, expected) => {
    expect(canAcceptFromManualIntake(currentFields)).toBe(expected);
  });
});

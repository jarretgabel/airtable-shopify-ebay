import { beforeEach, describe, expect, it, vi } from 'vitest';

const getConfiguredRecords = vi.fn();

vi.mock('@/services/app-api/airtable', () => ({
  getConfiguredRecords: (...args: unknown[]) => getConfiguredRecords(...args),
  createConfiguredRecord: vi.fn(),
}));

import { loadWorkflowImageRoleOptions, sortWorkflowImageRoleOptions } from '@/services/workflowImageRoles';

function rows(...names: string[]) {
  return names.map((Name, index) => ({ id: `rec${index}`, fields: { Name } }));
}

describe('workflow image role options', () => {
  beforeEach(() => {
    getConfiguredRecords.mockReset();
  });

  it('lists shared roles alphabetically, ignoring case, with Custom last', async () => {
    getConfiguredRecords.mockResolvedValue(rows('Top', 'front close left', 'Accessories', 'Front', 'Battery Pack', 'Front Angle'));

    const options = await loadWorkflowImageRoleOptions();

    expect(options.map((option) => option.label)).toEqual([
      'Accessories', 'Battery Pack', 'Front', 'Front Angle', 'front close left', 'Top', 'Custom',
    ]);
  });

  it('keeps built-in role values when sorting', async () => {
    getConfiguredRecords.mockResolvedValue(rows('Serial Plate', 'Connections', 'Connectors'));

    const options = await loadWorkflowImageRoleOptions();

    expect(options.map((option) => option.value)).toEqual(['connections', 'custom:Connectors', 'serial-plate', 'custom']);
  });

  it('keeps Custom last even when a role sorts after it', () => {
    const sorted = sortWorkflowImageRoleOptions([
      { value: 'custom', label: 'Custom', role: 'custom' },
      { value: 'custom:Driver', label: 'Driver', role: 'custom', customImageRole: 'Driver' },
      { value: 'custom:Cushions', label: 'Cushions', role: 'custom', customImageRole: 'Cushions' },
    ]);

    expect(sorted.map((option) => option.label)).toEqual(['Cushions', 'Driver', 'Custom']);
  });
});

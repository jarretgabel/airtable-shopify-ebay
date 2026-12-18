import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/services/app-api/airtable', () => ({ getConfiguredRecord: vi.fn() }));
vi.mock('@/services/usedGearQueue', () => ({ moveUsedGearWorkflowRecord: vi.fn() }));

import { getConfiguredRecord } from '@/services/app-api/airtable';
import { applyAssistantStatusChange } from '@/services/assistantStatusChange';
import { moveUsedGearWorkflowRecord } from '@/services/usedGearQueue';

const record = (status: string) => ({ id: 'recAAAAAAAAAAAA', createdTime: '', fields: { 'Workflow Status': status } });

describe('applyAssistantStatusChange', () => {
  beforeEach(() => vi.clearAllMocks());

  it('moves the item and accepts it on the way out of Pending Review', async () => {
    vi.mocked(getConfiguredRecord).mockResolvedValue(record('Pending Review'));
    const result = await applyAssistantStatusChange({ recordId: 'recAAAAAAAAAAAA', itemTitle: 'X', from: 'Pending Review', to: 'Testing In Progress' }, 'Adam');

    expect(moveUsedGearWorkflowRecord).toHaveBeenCalledWith('recAAAAAAAAAAAA', { 'Workflow Status': 'Pending Review' }, 'Testing In Progress', expect.objectContaining({ 'Accepted By': 'Adam' }));
    expect(result.path).toBe('/testing/recAAAAAAAAAAAA');
  });

  it('refuses when the item moved since the assistant looked', async () => {
    vi.mocked(getConfiguredRecord).mockResolvedValue(record('Shipped'));
    await expect(applyAssistantStatusChange({ recordId: 'recAAAAAAAAAAAA', itemTitle: 'X', from: 'Testing In Progress', to: 'Photography In Progress' }, 'Adam'))
      .rejects.toThrow(/now in Shipped/);
    expect(moveUsedGearWorkflowRecord).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendUsedGearRecordsToTrash } from '@/services/usedGearBulkTrash';

const { markPendingReviewUnqualifiedMock } = vi.hoisted(() => ({ markPendingReviewUnqualifiedMock: vi.fn() }));
vi.mock('@/services/usedGearQueue', () => ({ markPendingReviewUnqualified: markPendingReviewUnqualifiedMock }));

describe('sendUsedGearRecordsToTrash', () => {
  beforeEach(() => {
    markPendingReviewUnqualifiedMock.mockReset();
  });

  it('requires a reason and sends nothing without one', async () => {
    await expect(sendUsedGearRecordsToTrash(['a'], '   ')).rejects.toThrow('Unqualified reason is required.');
    expect(markPendingReviewUnqualifiedMock).not.toHaveBeenCalled();
  });

  it('sends every row once with the trimmed reason and keeps going past failures', async () => {
    markPendingReviewUnqualifiedMock.mockImplementation(async (id: string) => {
      if (id === 'c') throw new Error('Record not found');
      return { id };
    });

    const result = await sendUsedGearRecordsToTrash(['a', 'b', 'a', 'c', 'd', 'e', 'f'], '  Not a fit ');

    expect(markPendingReviewUnqualifiedMock).toHaveBeenCalledTimes(6);
    expect(markPendingReviewUnqualifiedMock).toHaveBeenCalledWith('a', 'Not a fit');
    expect(result.trashedIds).toEqual(['a', 'b', 'd', 'e', 'f']);
    expect(result.failed).toEqual([{ recordId: 'c', message: 'Record not found' }]);
  });
});

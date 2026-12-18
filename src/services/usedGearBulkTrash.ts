import { markPendingReviewUnqualified } from '@/services/usedGearQueue';

/** How many rows are sent at once; keeps big selections from flooding the API. */
const BULK_TRASH_CONCURRENCY = 4;

export interface BulkTrashFailure {
  recordId: string;
  message: string;
}

export interface BulkTrashResult {
  trashedIds: string[];
  failed: BulkTrashFailure[];
}

/** Marks every row Unqualified with the same reason and moves it to Trash Review. One failed row never stops the rest. */
export async function sendUsedGearRecordsToTrash(recordIds: string[], reason: string): Promise<BulkTrashResult> {
  const normalizedReason = reason.trim();
  if (!normalizedReason) {
    throw new Error('Unqualified reason is required.');
  }

  const result: BulkTrashResult = { trashedIds: [], failed: [] };
  const uniqueIds = [...new Set(recordIds)];

  for (let start = 0; start < uniqueIds.length; start += BULK_TRASH_CONCURRENCY) {
    const chunk = uniqueIds.slice(start, start + BULK_TRASH_CONCURRENCY);
    const settled = await Promise.allSettled(chunk.map((recordId) => markPendingReviewUnqualified(recordId, normalizedReason)));
    settled.forEach((outcome, index) => {
      const recordId = chunk[index]!;
      if (outcome.status === 'fulfilled') {
        result.trashedIds.push(recordId);
      } else {
        const message = outcome.reason instanceof Error ? outcome.reason.message : 'Unable to send this row to Trash.';
        result.failed.push({ recordId, message });
      }
    });
  }

  return result;
}

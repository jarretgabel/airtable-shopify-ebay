import type { DuplicatesResult } from '@contracts/crmDuplicates';
import { AppApiHttpError } from './errors';
import { getJson, postJson } from './http';

/** Possible duplicate contacts, merging and undo (#86). */

/** Null until the backend has the route; until then it answers 404. */
export async function listCrmDuplicates(): Promise<DuplicatesResult | null> {
  try {
    return await getJson<DuplicatesResult>('/api/dashboard/crm/duplicates');
  } catch (error) {
    if (error instanceof AppApiHttpError && error.statusCode === 404) return null;
    throw error;
  }
}

export function mergeCrmContacts(keepId: string, mergeIds: string[]): Promise<{ mergeIds: string[] }> {
  return postJson('/api/dashboard/crm/merges', { keepId, mergeIds });
}

export async function undoCrmMerge(mergeId: string): Promise<void> {
  await postJson(`/api/dashboard/crm/merges/${encodeURIComponent(mergeId)}/undo`, {});
}

/** Says these are different people, so they aren't matched again. */
export async function markCrmPeopleDifferent(keys: string[]): Promise<void> {
  await postJson('/api/dashboard/crm/duplicates/different', { keys });
}

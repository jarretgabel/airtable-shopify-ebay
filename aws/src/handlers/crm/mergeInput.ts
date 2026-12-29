import { badRequest, UUID } from './shared.js';

const MAX_PEOPLE = 50;
const PERSON_KEY = /^[cb]:.{1,300}$/;

function parseList(value: unknown, label: string, valid: RegExp, min: number): string[] {
  if (!Array.isArray(value) || value.length > MAX_PEOPLE || !value.every((entry) => typeof entry === 'string' && valid.test(entry))) throw badRequest(`${label} is not valid`, 'CRM_INVALID_BODY');
  const unique = [...new Set(value as string[])];
  if (unique.length < min) throw badRequest(`${label} needs at least ${min}`, 'CRM_INVALID_BODY');
  return unique;
}

export function parseMerge(body: Record<string, unknown>): { keepId: string; mergeIds: string[] } {
  const [keepId] = parseList([body.keepId], 'keepId', UUID, 1).map((id) => id.toLowerCase());
  const mergeIds = [...new Set(parseList(body.mergeIds, 'mergeIds', UUID, 1).map((id) => id.toLowerCase()))];
  if (mergeIds.includes(keepId)) throw badRequest('The contact to keep is also in the list to merge', 'CRM_INVALID_BODY');
  return { keepId, mergeIds };
}

/** Keys of people who are not the same person, as the duplicates list gave them. */
export const parseDifferent = (body: Record<string, unknown>): string[] => parseList(body.keys, 'keys', PERSON_KEY, 2);

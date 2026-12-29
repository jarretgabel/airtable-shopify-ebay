import type { ContactMerge, DuplicateGroup, DuplicatePerson, DuplicatesResult, MatchReason } from '@contracts/crmDuplicates';

/** Signal Path CRM: possible duplicate people (#86). The server finds them, across everyone; see @contracts/crmDuplicates. */

export const CRM_DUPLICATES_PATH = '/crm/duplicates';

export const MATCH_LABELS: Record<MatchReason, string> = {
  email: 'Same email (ignoring dots and +tags)',
  phone: 'Same phone',
  name: 'Same name',
};

export const savedContacts = (group: DuplicateGroup): DuplicatePerson[] => group.people.filter((person) => person.contactId);

/** The contact to keep by default: one with an email (a merge needs that when any has one), then the one with the most history. */
export function suggestedKeeper(group: DuplicateGroup): DuplicatePerson | null {
  return [...savedContacts(group)].sort((a, b) => {
    if (Boolean(a.email) !== Boolean(b.email)) return a.email ? -1 : 1;
    return (b.soldCount + b.boughtCount) - (a.soldCount + a.boughtCount);
  })[0] ?? null;
}

/** Why this contact can't be the one that is kept, if it can't. */
export function keepProblem(group: DuplicateGroup, keep: DuplicatePerson): string | null {
  return !keep.email && savedContacts(group).some((person) => person.email) ? 'Keep the contact that has an email.' : null;
}

/** What the Contacts page links to: duplicates to look at, or merges that can still be undone. Null when there are neither. */
export function duplicatesLink(result: DuplicatesResult | null): string | null {
  const count = result ? result.found.likely + result.found.possible : 0;
  if (count > 0) return `${count} possible duplicate${count === 1 ? '' : 's'}`;
  return result?.recentMerges.length ? 'Recent merges' : null;
}

export const mergeLabel = (merge: ContactMerge): string => `${merge.mergedName} into ${merge.keptName}`;

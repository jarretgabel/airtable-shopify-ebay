/**
 * Signal Path CRM: possible duplicate people. The same person often shows up as a seller contact, a Shopify buyer
 * and an eBay buyer under slightly different emails. Finding them is read-only; merging needs a server route (Jarret).
 */
import type { DirectoryEntry } from './contactDirectory';

export const CRM_DUPLICATES_PATH = '/crm/duplicates';

export type MatchReason = 'email' | 'phone' | 'name';

export const MATCH_LABELS: Record<MatchReason, string> = {
  email: 'Same email (ignoring dots and +tags)',
  phone: 'Same phone',
  name: 'Same name',
};

export interface DuplicateGroup {
  key: string;
  entries: DirectoryEntry[];
  reasons: MatchReason[];
  /** Email or phone match: very likely the same person. Name only: worth a look. */
  strength: 'likely' | 'possible';
}

/** Gmail ignores dots and anything after "+"; other providers ignore "+tags" only. */
export function normalizeEmail(email: string | null | undefined): string | null {
  const value = (email ?? '').trim().toLowerCase();
  const at = value.lastIndexOf('@');
  if (at < 1) return null;
  let local = value.slice(0, at).split('+')[0];
  let domain = value.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return local ? `${local}@${domain}` : null;
}

/** Last 10 digits, so "+1 (212) 555-0100" and "212.555.0100" match. Under 10 digits is not usable. */
export function normalizePhone(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
}

/** Full names only (two words or more), lower case, punctuation dropped. */
export function normalizeName(name: string | null | undefined): string | null {
  const words = (name ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return words.length >= 2 ? words.join(' ') : null;
}

export function findDuplicates(entries: DirectoryEntry[]): DuplicateGroup[] {
  const parent = entries.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    parent[index] = root;
    return root;
  };
  const reasonsByPair = new Map<string, Set<MatchReason>>();
  const link = (a: number, b: number, reason: MatchReason) => {
    parent[find(a)] = find(b);
    const pair = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (!reasonsByPair.has(pair)) reasonsByPair.set(pair, new Set());
    reasonsByPair.get(pair)?.add(reason);
  };

  const keyers: Array<[MatchReason, (entry: DirectoryEntry) => string | null]> = [
    ['email', (entry) => normalizeEmail(entry.email)],
    ['phone', (entry) => normalizePhone(entry.buyer?.phone)],
    ['name', (entry) => normalizeName(entry.name)],
  ];
  for (const [reason, keyOf] of keyers) {
    const first = new Map<string, number>();
    entries.forEach((entry, index) => {
      const key = keyOf(entry);
      if (!key) return;
      const seen = first.get(key);
      if (seen === undefined) first.set(key, index);
      else link(seen, index, reason);
    });
  }

  const groups = new Map<number, number[]>();
  entries.forEach((_, index) => {
    const root = find(index);
    groups.set(root, [...(groups.get(root) ?? []), index]);
  });

  const result: DuplicateGroup[] = [];
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const reasons = new Set<MatchReason>();
    for (const [pair, set] of reasonsByPair) {
      const [a] = pair.split(':').map(Number);
      if (members.includes(a)) set.forEach((reason) => reasons.add(reason));
    }
    const ordered = (['email', 'phone', 'name'] as MatchReason[]).filter((reason) => reasons.has(reason));
    result.push({
      key: members.map((index) => entries[index].key).join('|'),
      entries: members.map((index) => entries[index]),
      reasons: ordered,
      strength: ordered.some((reason) => reason !== 'name') ? 'likely' : 'possible',
    });
  }
  return result.sort((a, b) => (a.strength === b.strength ? b.entries.length - a.entries.length : a.strength === 'likely' ? -1 : 1));
}

/** The record to keep by default: a saved contact first, then the one with the most history. */
export function suggestedKeeper(group: DuplicateGroup): DirectoryEntry {
  return [...group.entries].sort((a, b) => {
    if (Boolean(a.contactId) !== Boolean(b.contactId)) return a.contactId ? -1 : 1;
    return (b.soldCount + b.boughtCount) - (a.soldCount + a.boughtCount);
  })[0];
}

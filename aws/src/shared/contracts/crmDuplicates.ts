/** Signal Path CRM: possible duplicate people (#86). The server matches across everyone; the page shows the groups. */

export type MatchReason = 'email' | 'phone' | 'name';

/** One saved contact, or a buyer known only from orders. */
export interface DuplicatePerson {
  /** c:<contact id> or b:<buyer key>. */
  key: string;
  /** Null for a buyer who isn't a saved contact. Only saved contacts can be merged. */
  contactId: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  types: Array<'seller' | 'buyer' | 'vendor'>;
  soldCount: number;
  boughtCount: number;
  spent: number;
  lastPurchase: string | null;
}

export interface DuplicateGroup {
  key: string;
  people: DuplicatePerson[];
  reasons: MatchReason[];
  /** Email or phone match: very likely the same person. Name only: worth a look. */
  strength: 'likely' | 'possible';
}

export interface ContactMerge { id: string; keptId: string; keptName: string; mergedName: string; mergedBy: string; mergedAt: string }

export interface DuplicatesResult {
  checked: { contacts: number; buyers: number };
  /** Every group found. `groups` holds the first DUPLICATE_GROUP_LIMIT, likely ones first. */
  found: { likely: number; possible: number };
  groups: DuplicateGroup[];
  recentMerges: ContactMerge[];
}

/** Keeps the answer well under Lambda's 6 MB limit after a large import. */
export const DUPLICATE_GROUP_LIMIT = 200;

/** Someone to check, with every address and number they are known by. */
export interface DuplicateCandidate { person: DuplicatePerson; emails: Array<string | null>; phones: Array<string | null> }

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

/** Two people's keys as one, whichever order they come in. */
export const pairKey = (a: string, b: string): string => (a < b ? `${a}\n${b}` : `${b}\n${a}`);

const REASONS: MatchReason[] = ['email', 'phone', 'name'];

/** Groups people who share an email, phone or full name. `different` holds the pairs (pairKey) the team said are two people. */
export function findDuplicates(candidates: DuplicateCandidate[], different: ReadonlySet<string> = new Set()): DuplicateGroup[] {
  const parent = candidates.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    parent[index] = root;
    return root;
  };
  const matches: Array<{ index: number; reason: MatchReason }> = [];
  const keysOf: Record<MatchReason, (candidate: DuplicateCandidate) => Array<string | null>> = {
    email: ({ emails }) => emails.map(normalizeEmail),
    phone: ({ phones }) => phones.map(normalizePhone),
    name: ({ person }) => [normalizeName(person.name)],
  };
  for (const reason of REASONS) {
    const byKey = new Map<string, number[]>();
    candidates.forEach((candidate, index) => {
      for (const key of new Set(keysOf[reason](candidate))) {
        if (!key) continue;
        const seen = byKey.get(key);
        if (!seen) { byKey.set(key, [index]); continue; }
        for (const other of seen) {
          if (different.has(pairKey(candidates[other].person.key, candidate.person.key))) continue;
          parent[find(other)] = find(index);
          matches.push({ index, reason });
        }
        seen.push(index);
      }
    });
  }

  const members = new Map<number, number[]>();
  candidates.forEach((_, index) => members.set(find(index), [...(members.get(find(index)) ?? []), index]));
  const reasons = new Map<number, Set<MatchReason>>();
  for (const { index, reason } of matches) reasons.set(find(index), (reasons.get(find(index)) ?? new Set<MatchReason>()).add(reason));

  return [...members].flatMap(([root, indexes]): DuplicateGroup[] => {
    if (indexes.length < 2) return [];
    const people = indexes.map((index) => candidates[index].person);
    const ordered = REASONS.filter((reason) => reasons.get(root)?.has(reason));
    return [{ key: people.map((person) => person.key).join('|'), people, reasons: ordered, strength: ordered.some((reason) => reason !== 'name') ? 'likely' : 'possible' }];
  }).sort((a, b) => (a.strength === b.strength ? b.people.length - a.people.length : a.strength === 'likely' ? -1 : 1));
}

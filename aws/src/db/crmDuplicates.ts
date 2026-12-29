import {
  DUPLICATE_GROUP_LIMIT, findDuplicates, pairKey, type ContactMerge, type DuplicateCandidate, type DuplicatePerson, type DuplicatesResult,
} from '../shared/contracts/crmDuplicates.js';
import type { Queryable } from './sellersSummary.js';

/** Finds people who look like the same person, across every contact and everyone who ever bought (#86). Reads only. */

type Row = Record<string, unknown>;
const text = (value: unknown): string | null => (value == null ? null : String(value));
const list = (value: unknown): string[] => (value as string[] | null) ?? [];
const lower = (value: string | null): string => (value ?? '').trim().toLowerCase();

const RECENT_MERGES = 20;

/** Every contact that wasn't merged away, with the addresses and numbers of the ones merged into it. */
async function contactCandidates(db: Queryable): Promise<DuplicateCandidate[]> {
  const { rows } = await db.query(
    `SELECT c.id, c.name, c.email, c.best_phone, c.location, c.types, coalesce(sold.items, 0)::int AS sold,
       known.emails, known.phones
     FROM contacts c
     JOIN (
       SELECT coalesce(m.merged_into, m.id) AS id,
         array_agg(DISTINCT e.email) FILTER (WHERE e.email IS NOT NULL) AS emails,
         array_agg(DISTINCT p.phone) FILTER (WHERE p.phone IS NOT NULL) AS phones
       FROM contacts m
       CROSS JOIN LATERAL unnest(m.alternate_emails || m.email) AS e (email)
       CROSS JOIN LATERAL unnest(ARRAY[m.phone, m.mobile_phone, m.office_phone]) AS p (phone)
       GROUP BY 1
     ) known ON known.id = c.id
     LEFT JOIN (SELECT seller_contact_id, count(*) AS items FROM items WHERE deleted_at IS NULL GROUP BY 1) sold ON sold.seller_contact_id = c.id
     WHERE c.merged_into IS NULL ORDER BY c.created_at, c.id`,
  );
  return rows.map((row: Row) => {
    const sold = Number(row.sold);
    const types = list(row.types) as DuplicatePerson['types'];
    return {
      person: {
        key: `c:${String(row.id)}`, contactId: String(row.id), name: text(row.name), email: text(row.email), phone: text(row.best_phone), location: text(row.location),
        types: sold > 0 && !types.includes('seller') ? ['seller', ...types] : [...types], soldCount: sold, boughtCount: 0, spent: 0, lastPurchase: null,
      },
      emails: list(row.emails), phones: list(row.phones),
    };
  });
}

/** Buyers, grouped the way the Buyers list does it (buyers.ts): by email, or by name without one. */
async function buyerCandidates(db: Queryable): Promise<DuplicateCandidate[]> {
  const { rows } = await db.query(
    `WITH sales AS (
       SELECT nullif(btrim(fields->>'Buyer Name'), '') AS name, nullif(btrim(fields->>'Buyer Email'), '') AS email,
         nullif(btrim(fields->>'Buyer Phone'), '') AS phone, nullif(btrim(fields->>'Buyer Ship To'), '') AS ship_to,
         CASE WHEN fields->>'Sale Price' ~ '^[0-9]+(\\.[0-9]+)?$' THEN (fields->>'Sale Price')::numeric END AS price,
         CASE WHEN fields->>'Sold At' ~ '^\\d{4}-\\d{2}-\\d{2}' THEN substr(fields->>'Sold At', 1, 10) END AS sold_at
       FROM records WHERE deleted_at IS NULL AND (fields ? 'Buyer Name' OR fields ? 'Buyer Email')
     )
     SELECT lower(coalesce(email, name)) AS key, count(*)::int AS items, coalesce(sum(price), 0)::float AS spent, max(sold_at) AS last_purchase,
       (array_agg(name ORDER BY sold_at DESC NULLS LAST) FILTER (WHERE name IS NOT NULL))[1] AS name, max(email) AS email,
       (array_agg(ship_to ORDER BY sold_at DESC NULLS LAST) FILTER (WHERE ship_to IS NOT NULL))[1] AS ship_to,
       array_agg(DISTINCT phone) FILTER (WHERE phone IS NOT NULL) AS phones
     FROM sales WHERE coalesce(email, name) IS NOT NULL GROUP BY 1 ORDER BY 1`,
  );
  return rows.map((row: Row) => ({
    person: {
      key: `b:${String(row.key)}`, contactId: null, name: text(row.name), email: text(row.email), phone: list(row.phones)[0] ?? null, location: text(row.ship_to),
      types: ['buyer'], soldCount: 0, boughtCount: Number(row.items), spent: Number(row.spent), lastPurchase: text(row.last_purchase),
    },
    emails: [text(row.email)], phones: list(row.phones),
  }));
}

/** Purchases under one of a contact's own addresses are theirs, not a second person. */
function foldBuyers(contacts: DuplicateCandidate[], buyers: DuplicateCandidate[]): DuplicateCandidate[] {
  const owner = new Map<string, DuplicateCandidate>();
  for (const contact of contacts) for (const email of contact.emails) if (!owner.has(lower(email))) owner.set(lower(email), contact);
  // Their own main address wins over someone else's alternate one.
  for (const contact of contacts) if (contact.person.email) owner.set(lower(contact.person.email), contact);
  const loose: DuplicateCandidate[] = [];
  for (const buyer of buyers) {
    const contact = buyer.person.email ? owner.get(lower(buyer.person.email)) : undefined;
    if (!contact) { loose.push(buyer); continue; }
    const { person } = contact;
    person.boughtCount += buyer.person.boughtCount;
    person.spent += buyer.person.spent;
    person.lastPurchase = [person.lastPurchase, buyer.person.lastPurchase].filter(Boolean).sort().pop() ?? null;
    person.name ??= buyer.person.name;
    person.phone ??= buyer.person.phone;
    if (!person.types.includes('buyer')) person.types.push('buyer');
    contact.phones.push(...buyer.phones);
  }
  return [...contacts, ...loose];
}

async function listRecentMerges(db: Queryable): Promise<ContactMerge[]> {
  const { rows } = await db.query(
    `SELECT m.id, m.kept_id, m.merged_by, m.merged_at, coalesce(k.name, k.email, k.best_phone) AS kept, coalesce(g.name, g.email, g.best_phone) AS merged, g.email AS merged_email
     FROM crm_contact_merges m JOIN contacts k ON k.id = m.kept_id JOIN contacts g ON g.id = m.merged_id
     WHERE m.undone_at IS NULL ORDER BY m.merged_at DESC, m.id LIMIT ${RECENT_MERGES}`,
  );
  return rows.map((row: Row) => ({
    id: String(row.id), keptId: String(row.kept_id), keptName: String(row.kept),
    // The names are often the same, so the address tells them apart.
    mergedName: row.merged_email && row.merged !== row.merged_email ? `${String(row.merged)} (${String(row.merged_email)})` : String(row.merged),
    mergedBy: String(row.merged_by), mergedAt: new Date(row.merged_at as string | Date).toISOString(),
  }));
}

export async function listDuplicates(db: Queryable): Promise<DuplicatesResult> {
  const contacts = await contactCandidates(db);
  const buyers = await buyerCandidates(db);
  const different = await db.query(`SELECT key_a, key_b FROM crm_not_duplicates`);
  const groups = findDuplicates(foldBuyers(contacts, buyers), new Set(different.rows.map((row) => pairKey(String(row.key_a), String(row.key_b)))));
  const likely = groups.filter((group) => group.strength === 'likely').length;
  return {
    checked: { contacts: contacts.length, buyers: buyers.length },
    found: { likely, possible: groups.length - likely },
    groups: groups.slice(0, DUPLICATE_GROUP_LIMIT),
    recentMerges: await listRecentMerges(db),
  };
}

/** Remembers that these are all different people, so they aren't matched with each other again. */
export async function markDifferent(db: Queryable, keys: string[], by: string): Promise<void> {
  const pairs = [...new Set(keys.flatMap((a, index) => keys.slice(index + 1).filter((b) => b !== a).map((b) => pairKey(a, b))))].map((pair) => pair.split('\n'));
  await db.query(
    `INSERT INTO crm_not_duplicates (key_a, key_b, marked_by) SELECT a, b, $3 FROM unnest($1::text[], $2::text[]) AS x (a, b) ON CONFLICT DO NOTHING`,
    [pairs.map(([a]) => a), pairs.map(([, b]) => b), by],
  );
}

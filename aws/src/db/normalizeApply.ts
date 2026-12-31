import type { ClientBase } from 'pg';
import { addAudit } from './crmHistory.js';
import { latest, markFromRequests, type MailingListMark } from './mailingList.js';
import { normalizeListing, phoneKey, type ContactRow, type ItemRow } from './normalize.js';
import { KEPT_CONTACT_ID, type Queryable } from './sellersSummary.js';

export interface MirrorRecord {
  recordId: string;
  fields: Record<string, unknown>;
  sourceCreatedAt: string | null;
  deletedAt: string | null;
}

export interface MergedContact extends ContactRow {
  alternateEmails: string[];
}

export interface MergeResult {
  contacts: MergedContact[];
  // Every email seen (primary or alternate) -> its contact's primary email.
  primaryByEmail: Map<string, string>;
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

// Same person, different address: identical local part (aol vs gmail) or a typo within two edits.
function looksLikeSamePerson(a: string, b: string): boolean {
  return a.split('@')[0] === b.split('@')[0] || editDistance(a, b) <= 2;
}

// Rows must be oldest first. Matching: same email, or a new email that shares a 10-digit phone with an existing
// contact AND looks like the same address (typo or alias). A phone shared by unrelated emails (household) never merges.
// Later records win per field and opt-in is sticky. The primary email is the most frequently seen one (newest on ties).
export function mergeContacts(rows: ContactRow[]): MergeResult {
  interface Group { rows: ContactRow[]; emailCounts: Map<string, number>; emailLast: Map<string, number>; phones: Set<string> }
  const groups: Group[] = [];
  const groupByEmail = new Map<string, Group>();
  const groupsByPhone = new Map<string, Set<Group>>();

  rows.forEach((row, index) => {
    let group = groupByEmail.get(row.email);
    const phone = phoneKey(row.phone);
    if (!group && phone) {
      group = [...(groupsByPhone.get(phone) ?? [])].find((candidate) =>
        [...candidate.emailCounts.keys()].some((email) => looksLikeSamePerson(email, row.email)));
    }
    if (!group) {
      group = { rows: [], emailCounts: new Map(), emailLast: new Map(), phones: new Set() };
      groups.push(group);
    }
    group.rows.push(row);
    group.emailCounts.set(row.email, (group.emailCounts.get(row.email) ?? 0) + 1);
    group.emailLast.set(row.email, index);
    groupByEmail.set(row.email, group);
    if (phone) {
      group.phones.add(phone);
      const set = groupsByPhone.get(phone) ?? new Set<Group>();
      set.add(group);
      groupsByPhone.set(phone, set);
    }
  });

  const contacts: MergedContact[] = [];
  const primaryByEmail = new Map<string, string>();
  for (const group of groups) {
    const emails = [...group.emailCounts.keys()].sort(
      (a, b) => group.emailCounts.get(b)! - group.emailCounts.get(a)! || group.emailLast.get(b)! - group.emailLast.get(a)!,
    );
    const merged = group.rows.reduce<ContactRow>((acc, row) => ({
      email: emails[0],
      phone: row.phone ?? acc.phone,
      zipCode: row.zipCode ?? acc.zipCode,
      location: row.location ?? acc.location,
      howDidYouHear: row.howDidYouHear ?? acc.howDidYouHear,
      mailingListOptIn: acc.mailingListOptIn || row.mailingListOptIn,
    }), { ...group.rows[0], email: emails[0], mailingListOptIn: false });
    contacts.push({ ...merged, alternateEmails: emails.slice(1) });
    for (const email of emails) primaryByEmail.set(email, emails[0]);
  }
  return { contacts, primaryByEmail };
}

/** All records in the table, or only the given ids. */
export async function readMirrorListings(client: ClientBase, baseId: string, tableId: string, recordIds?: string[]): Promise<MirrorRecord[]> {
  const result = await client.query(
    `SELECT record_id, fields, source_created_at, deleted_at FROM records
     WHERE base_id = $1 AND table_id = $2 AND ($3::text[] IS NULL OR record_id = ANY($3))
     ORDER BY source_created_at NULLS FIRST, record_id`,
    [baseId, tableId, recordIds ?? null],
  );
  return result.rows.map((row) => ({
    recordId: row.record_id,
    fields: row.fields,
    sourceCreatedAt: row.source_created_at ? new Date(row.source_created_at).toISOString() : null,
    deletedAt: row.deleted_at ? new Date(row.deleted_at).toISOString() : null,
  }));
}

const ROWS_PER_STATEMENT = 400;

// One multi-row statement per chunk instead of one query per row (the per-row version took ~17 min over the network).
async function bulkWrite(
  client: ClientBase,
  table: string,
  columns: string[],
  rows: unknown[][],
  options: { casts?: Record<string, string>; conflict?: string; returning?: string } = {},
): Promise<Array<Record<string, string>>> {
  const returned: Array<Record<string, string>> = [];
  for (let start = 0; start < rows.length; start += ROWS_PER_STATEMENT) {
    const chunk = rows.slice(start, start + ROWS_PER_STATEMENT);
    const values: unknown[] = [];
    const tuples = chunk.map((row) => {
      const placeholders = row.map((value, column) => {
        values.push(value);
        const cast = options.casts?.[columns[column]];
        return `$${values.length}${cast ? `::${cast}` : ''}`;
      });
      return `(${placeholders.join(', ')})`;
    });
    const result = await client.query(
      `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${tuples.join(', ')} ${options.conflict ?? ''} ${options.returning ? `RETURNING ${options.returning}` : ''}`,
      values,
    );
    returned.push(...result.rows);
  }
  return returned;
}

const CONTACT_COLUMNS = ['email', 'alternate_emails', 'phone', 'zip_code', 'location', 'how_did_you_hear',
  'mailing_list_opt_in', 'mailing_list_left_at', 'mailing_list_joined_at'];
export const ITEM_COLUMNS = [
  'source_record_id', 'sku', 'make', 'model', 'serial_number', 'component_type', 'condition', 'cost', 'offer_amount',
  'paid_amount', 'retail_price', 'arrival_date', 'workflow_status', 'workflow_source', 'jotform_submission_id', 'seller_contact_id',
  'vendor', 'shopify_order_id', 'shopify_order_name', 'post_sale_outcome', 'post_sale_outcome_at', 'refund_amount',
  'refund_reason', 'return_received_at', 'restock_disposition', 'source_created_at', 'deleted_at',
];

const upsertSet = (columns: string[], keep: string[]) =>
  columns.filter((column) => !keep.includes(column)).map((column) => `${column} = EXCLUDED.${column}`).join(', ');

/** One items row, in ITEM_COLUMNS order. */
export function itemValues(record: MirrorRecord, item: ItemRow, contactId: string | null): unknown[] {
  return [
    record.recordId, item.sku, item.make, item.model, item.serialNumber, item.componentType, item.condition,
    item.cost, item.offerAmount, item.paidAmount, item.retailPrice, item.arrivalDate, item.workflowStatus, item.workflowSource,
    item.jotformSubmissionId, contactId, item.vendor, item.shopifyOrderId, item.shopifyOrderName, item.postSaleOutcome,
    item.postSaleOutcomeAt, item.refundAmount, item.refundReason, item.returnReceivedAt, item.restockDisposition,
    record.sourceCreatedAt, record.deletedAt,
  ];
}

export interface RecordContact {
  recordId: string;
  contact: ContactRow | null;
  /** When the request came in. */
  requestedAt: Date | null;
}

/** Each merged seller's mailing list mark, from what is stored and the requests with the box ticked. */
function mailingListMarks(
  stored: Array<Record<string, unknown>>,
  contacts: MergedContact[],
  primaryByEmail: Map<string, string>,
  requests: RecordContact[],
): Array<MailingListMark & { cameBack: boolean }> {
  const markOf = (row: Record<string, unknown>): MailingListMark => ({
    onList: row.mailing_list_opt_in === true, leftAt: row.mailing_list_left_at as Date | null, joinedAt: row.mailing_list_joined_at as Date | null,
  });
  const byEmail = new Map(stored.map((row) => [(row.email ?? row.id) as string, { keptId: row.id as string, mark: markOf(row) }]));
  const marksByPerson = new Map<string, MailingListMark[]>();
  for (const { keptId, mark } of byEmail.values()) marksByPerson.set(keptId, [...(marksByPerson.get(keptId) ?? []), mark]);
  const tickedAt = new Map<string, Date | null>();
  for (const { contact, requestedAt } of requests) {
    const primary = contact?.mailingListOptIn ? primaryByEmail.get(contact.email) : undefined;
    if (primary) tickedAt.set(primary, latest([tickedAt.get(primary) ?? null, requestedAt]));
  }
  return contacts.map((contact) => {
    const known = [contact.email, ...contact.alternateEmails].flatMap((email) => byEmail.get(email) ?? []);
    const person = known.flatMap((row) => marksByPerson.get(row.keptId) ?? []);
    return markFromRequests(
      known.map((row) => row.mark),
      { leftAt: latest(person.map((mark) => mark.leftAt)), joinedAt: latest(person.map((mark) => mark.joinedAt)) },
      { ever: contact.mailingListOptIn, at: tickedAt.get(contact.email) ?? null },
    );
  });
}

/** Merges the sellers of every record and lists the contacts rows that are missing or out of date. Reads only. */
export async function planContacts(client: ClientBase, rows: RecordContact[]) {
  const { contacts, primaryByEmail } = mergeContacts(rows.flatMap((row) => (row.contact ? [row.contact] : [])));
  // A merged contact's row keeps its own details, but its items belong to the contact that was kept.
  const stored = await client.query(`SELECT ${KEPT_CONTACT_ID} AS id, ${CONTACT_COLUMNS.join(', ')} FROM contacts`);
  const idByEmail = new Map<string, string>(stored.rows.map((row) => [row.email, row.id]));
  const storedKeys = new Map<string, string>(
    stored.rows.map((row) => [row.email, JSON.stringify(CONTACT_COLUMNS.map((column) => row[column]))]),
  );
  const marks = mailingListMarks(stored.rows, contacts, primaryByEmail, rows);
  const changed = contacts
    .map((c, index) => [c.email, c.alternateEmails, c.phone, c.zipCode, c.location, c.howDidYouHear,
      marks[index].onList, marks[index].leftAt, marks[index].joinedAt])
    .filter((values) => storedKeys.get(values[0] as string) !== JSON.stringify(values));
  const cameBack = contacts.flatMap((c, index) => (marks[index].cameBack ? [c.email] : []));
  return { contacts, primaryByEmail, idByEmail, changed, cameBack };
}

/**
 * Brings contacts, and every existing item's link to its contact, in step with the given rows, which must cover every
 * record (oldest first): one seller edit can merge or split contacts shared with other records.
 * The lock lasts until the transaction ends, so read the rows after taking it (lockContacts).
 */
export async function writeContacts(client: ClientBase, rows: RecordContact[]): Promise<Map<string, string | null>> {
  const { primaryByEmail, idByEmail, changed, cameBack } = await planContacts(client, rows);
  const written = await bulkWrite(client, 'contacts', CONTACT_COLUMNS, changed, {
    conflict: `ON CONFLICT (email) DO UPDATE SET ${upsertSet(CONTACT_COLUMNS, ['email'])}, updated_at = now()`,
    returning: `${KEPT_CONTACT_ID} AS id, email`,
  });
  for (const row of written) idByEmail.set(row.email, row.id);
  for (const email of cameBack) {
    await addAudit(client, 'contact', idByEmail.get(email) as string, 'update', { mailing_list: { from: false, to: true } }, 'quote request');
  }

  const contactIds = new Map(rows.map(({ recordId, contact }) => {
    const primary = contact ? primaryByEmail.get(contact.email) : undefined;
    return [recordId, primary ? idByEmail.get(primary) ?? null : null] as const;
  }));
  await client.query(
    `UPDATE items SET seller_contact_id = link.contact_id, updated_at = now()
     FROM unnest($1::text[], $2::uuid[]) AS link (record_id, contact_id)
     WHERE items.source_record_id = link.record_id AND items.seller_contact_id IS DISTINCT FROM link.contact_id`,
    [[...contactIds.keys()], [...contactIds.values()]],
  );
  return contactIds;
}

/** Serializes contact merges. Always take record row locks first, then this, then write items, or saves can deadlock. */
export async function lockContacts(client: Queryable): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('normalized-contacts'))`);
}

/** Upserts the items rows and replaces their child rows. With no contactIds, existing contact links are left alone. */
export async function writeItems(
  client: ClientBase,
  records: MirrorRecord[],
  contactIds: Map<string, string | null> | null,
): Promise<{ listings: number; statusHistory: number; images: number }> {
  const mapped = records.map((record) => ({ record, normalized: normalizeListing(record.fields) }));
  const keep = contactIds ? ['source_record_id'] : ['source_record_id', 'seller_contact_id'];
  const itemRows = await bulkWrite(
    client,
    'items',
    ITEM_COLUMNS,
    mapped.map(({ record, normalized }) => itemValues(record, normalized.item, contactIds?.get(record.recordId) ?? null)),
    {
      conflict: `ON CONFLICT (source_record_id) DO UPDATE SET ${upsertSet(ITEM_COLUMNS, keep)}, updated_at = now()`,
      returning: 'id, source_record_id',
    },
  );
  const itemIds = new Map<string, string>(itemRows.map((row) => [row.source_record_id, row.id]));

  // Children are rebuilt from the record each time.
  for (const table of ['listings', 'item_status_history', 'item_images']) {
    await client.query(`DELETE FROM ${table} WHERE item_id = ANY($1::uuid[])`, [[...itemIds.values()]]);
  }

  const listingRows = mapped.flatMap(({ record, normalized }) =>
    normalized.listings.map((l) => [
      itemIds.get(record.recordId), l.channel, l.status, l.price, l.quantity, l.externalProductId, l.externalOfferId,
      l.publishedAt, l.closedAt, l.closeResult,
    ]));
  await bulkWrite(client, 'listings',
    ['item_id', 'channel', 'status', 'price', 'quantity', 'external_product_id', 'external_offer_id', 'published_at', 'closed_at', 'close_result'],
    listingRows);

  const historyRows = mapped.flatMap(({ record, normalized }) =>
    normalized.statusHistory.map((h) => [itemIds.get(record.recordId), h.status, h.changedAt, h.changedBy]));
  await bulkWrite(client, 'item_status_history', ['item_id', 'status', 'changed_at', 'changed_by'], historyRows);

  const imageRows = mapped.flatMap(({ record, normalized }) =>
    normalized.images.map((i) => [itemIds.get(record.recordId), i.position, JSON.stringify(i.attachment), i.altText, i.role]));
  await bulkWrite(client, 'item_images', ['item_id', 'position', 'attachment', 'alt_text', 'role'], imageRows, {
    casts: { attachment: 'jsonb' },
  });
  return { listings: listingRows.length, statusHistory: historyRows.length, images: imageRows.length };
}

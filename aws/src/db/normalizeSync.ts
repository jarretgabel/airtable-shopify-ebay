import type { ClientBase } from 'pg';
import { mapContact, normalizeListing, SELLER_FIELDS } from './normalize.js';
import {
  ITEM_COLUMNS, itemValues, lockContacts, planContacts, readMirrorListings, writeContacts, writeItems,
  type MirrorRecord, type RecordContact,
} from './normalizeApply.js';

interface SourceTable {
  baseId: string;
  tableId: string;
}

export interface NormalizeDrift {
  /** Records whose items row or child rows are missing or out of date. */
  recordIds: string[];
  missingItems: number;
  /** Out-of-date rows per items column, plus listings and item_status_history. */
  changed: Record<string, number>;
  /** "stored status -> actual status" counts. */
  statusChanges: Record<string, number>;
  staleContacts: number;
  /** Live items with no records row. Archived records leave these on purpose, so they are only counted. */
  itemsWithoutRecord: number;
}

export interface NormalizeReport {
  records: number;
  updatedItems: number;
  updatedContacts: number;
}

const contactsOf = (records: MirrorRecord[]): RecordContact[] =>
  records.map((record) => ({
    recordId: record.recordId, contact: mapContact(record.fields), requestedAt: record.sourceCreatedAt ? new Date(record.sourceCreatedAt) : null,
  }));

/** Every record's seller fields only, in the order mergeContacts needs. Full rows are about 50 times larger. */
async function readRecordContacts(client: ClientBase, table: SourceTable): Promise<RecordContact[]> {
  const picked = SELLER_FIELDS.map((name) => `'${name}', fields -> '${name}'`).join(', ');
  const result = await client.query(
    `SELECT record_id, source_created_at, jsonb_build_object(${picked}) AS fields FROM records
     WHERE base_id = $1 AND table_id = $2
     ORDER BY source_created_at NULLS FIRST, record_id`,
    [table.baseId, table.tableId],
  );
  return result.rows.map((row) => ({ recordId: row.record_id, contact: mapContact(row.fields), requestedAt: row.source_created_at }));
}

/**
 * Brings one saved record's items, contacts, listings and history rows up to date. Run inside the save's transaction,
 * after the record is written.
 */
export async function refreshNormalizedRecord(
  client: ClientBase,
  table: SourceTable,
  record: MirrorRecord,
  previousFields: Record<string, unknown> | null,
): Promise<void> {
  const contact = mapContact(record.fields);
  const previous = previousFields ? mapContact(previousFields) : null;
  const known = await client.query('SELECT 1 FROM items WHERE source_record_id = $1', [record.recordId]);
  const isNew = known.rows.length === 0;

  if (JSON.stringify(contact) !== JSON.stringify(previous) || (isNew && contact)) {
    await lockContacts(client);
    await writeItems(client, [record], await writeContacts(client, await readRecordContacts(client, table)));
  } else {
    await writeItems(client, [record], null);
  }
}

const NUMERIC_COLUMNS = new Set(['cost', 'offer_amount', 'paid_amount', 'retail_price', 'refund_amount', 'price']);

function comparable(column: string, value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (NUMERIC_COLUMNS.has(column)) return String(Number(value));
  return JSON.stringify(value).replace(/^"|"$/g, '');
}

const LISTING_KEYS = ['channel', 'status', 'price', 'quantity', 'external_product_id', 'external_offer_id', 'published_at', 'closed_at', 'close_result'];
const HISTORY_KEYS = ['status', 'changed_at', 'changed_by'];
const rowKey = (columns: string[], values: unknown[]) => columns.map((column, i) => comparable(column, values[i])).join('|');

async function readChildKeys(client: ClientBase, table: string, columns: string[]): Promise<Map<string, string>> {
  const result = await client.query(`SELECT item_id, ${columns.join(', ')} FROM ${table}`);
  const byItem = new Map<string, string[]>();
  for (const row of result.rows) {
    byItem.set(row.item_id, [...(byItem.get(row.item_id) ?? []), rowKey(columns, columns.map((column) => row[column]))]);
  }
  return new Map([...byItem].map(([itemId, keys]) => [itemId, keys.sort().join('\n')]));
}

/** Compares the stored tables with what the records say they should hold. Reads only. item_images has no readers and is skipped. */
export async function findNormalizeDrift(client: ClientBase, records: MirrorRecord[]): Promise<NormalizeDrift> {
  const contactRows = contactsOf(records);
  const { primaryByEmail, idByEmail, changed: staleContacts } = await planContacts(client, contactRows);
  const columns = ITEM_COLUMNS.map((column) => (column === 'arrival_date' ? 'arrival_date::text AS arrival_date' : column));
  const stored = await client.query(`SELECT id, ${columns.join(', ')} FROM items`);
  const storedByRecord = new Map(stored.rows.map((row) => [row.source_record_id as string, row]));
  const listings = await readChildKeys(client, 'listings', LISTING_KEYS);
  const history = await readChildKeys(client, 'item_status_history', HISTORY_KEYS);

  const recordIds: string[] = [];
  const changed: Record<string, number> = {};
  const statusChanges: Record<string, number> = {};
  let missingItems = 0;
  records.forEach((record, index) => {
    const row = storedByRecord.get(record.recordId);
    if (!row) {
      missingItems += 1;
      recordIds.push(record.recordId);
      return;
    }
    const normalized = normalizeListing(record.fields);
    const email = contactRows[index].contact?.email;
    const primary = email ? primaryByEmail.get(email) : undefined;
    // A contact that is not stored yet cannot match any existing link.
    const contactId = primary ? idByEmail.get(primary) ?? 'not stored yet' : null;
    const wrong = itemValues(record, normalized.item, contactId).flatMap((value, i) =>
      (comparable(ITEM_COLUMNS[i], value) === comparable(ITEM_COLUMNS[i], row[ITEM_COLUMNS[i]]) ? [] : [ITEM_COLUMNS[i]]));
    const listingKeys = normalized.listings.map((l) => rowKey(LISTING_KEYS, [
      l.channel, l.status, l.price, l.quantity, l.externalProductId, l.externalOfferId, l.publishedAt, l.closedAt, l.closeResult,
    ]));
    const historyKeys = normalized.statusHistory.map((h) => rowKey(HISTORY_KEYS, [h.status, h.changedAt, h.changedBy]));
    if (listingKeys.sort().join('\n') !== (listings.get(row.id) ?? '')) wrong.push('listings');
    if (historyKeys.sort().join('\n') !== (history.get(row.id) ?? '')) wrong.push('item_status_history');
    if (wrong.length === 0) return;
    recordIds.push(record.recordId);
    for (const name of wrong) changed[name] = (changed[name] ?? 0) + 1;
    if (wrong.includes('workflow_status')) {
      const move = `${row.workflow_status ?? 'No status'} -> ${normalized.item.workflowStatus ?? 'No status'}`;
      statusChanges[move] = (statusChanges[move] ?? 0) + 1;
    }
  });

  const known = new Set(records.map((record) => record.recordId));
  return {
    recordIds, missingItems, changed, statusChanges,
    staleContacts: staleContacts.length,
    itemsWithoutRecord: stored.rows.filter((row) => !row.deleted_at && !known.has(row.source_record_id)).length,
  };
}

/** Repairs only what has drifted, in one transaction, so app saves to other items are not held up. Safe to run again. */
export async function normalizeListings(client: ClientBase, baseId: string, tableId: string): Promise<NormalizeReport> {
  const before = await readMirrorListings(client, baseId, tableId);
  const drift = await findNormalizeDrift(client, before);

  await client.query('BEGIN');
  try {
    // Lock, then read again: a save may have landed since the comparison.
    await client.query(
      'SELECT 1 FROM records WHERE base_id = $1 AND table_id = $2 AND record_id = ANY($3) ORDER BY record_id FOR UPDATE',
      [baseId, tableId, drift.recordIds],
    );
    await lockContacts(client);
    const contactIds = await writeContacts(client, await readRecordContacts(client, { baseId, tableId }));
    const drifted = await readMirrorListings(client, baseId, tableId, drift.recordIds);
    await writeItems(client, drifted, contactIds);
    await client.query('COMMIT');
    return { records: before.length, updatedItems: drifted.length, updatedContacts: drift.staleContacts };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

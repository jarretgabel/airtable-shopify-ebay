// SB Inventory (appjQj8FQfFZ2ogMz/tblirsoRIFPDMHxb0) was cloned to make the production Listings
// table, then the two diverged: Listings grew new columns, some SB fields got renamed. This maps
// the overlapping fields and matches rows by SKU, not Airtable record id, because the two bases
// have entirely different record ids for what is logically the same item.
//
// Photos/attachments are deliberately excluded. "Status" maps to Listings' "Status" field, not
// "Workflow Status" -- the two have unrelated value sets and Workflow Status drives app logic.
//
// Component, Shipping Method and Shipping Dims are deliberately NOT mapped: a dry run showed
// production has independently updated values for these on the large majority of rows (a cleaned
// -up component taxonomy -- some Inventory Notes even record "[Former Component tags: ...]" --
// an updated shipping-carrier default, and auto-added weight prefixes on dims). Syncing those
// from SB would revert real production changes, not fix staleness.
export const FIELD_MAP: Record<string, string> = {
  SKU: 'SKU',
  Status: 'Status',
  'Arrival Date': 'Arrival Date',
  Make: 'Make',
  Model: 'Model',
  Cost: 'Cost',
  'Sold Amount': 'Sale Price',
  'Inventory Notes': 'Inventory Notes',
  'Serial Number': 'Serial Number',
  Voltage: 'Voltage',
  'Testing Notes': 'Testing Notes',
  'Audiogon Rating': 'Audiogon Rating',
  'Cosmetic Condition Notes': 'Customer Cosmetic Notes',
  Tested: 'Tested',
  'Testing Time': 'Testing Time',
  "Photo'd": "Photo'd",
  'Listing Created': 'Listed At',
  Location: 'Storage Location',
  Shipped: 'Shipped At',
  'Service Notes': 'Service Notes',
  'Service Time': 'Service Time',
  'Original Box': 'Original Box',
  Manual: 'Manual',
  Remote: 'Remote',
  'Power Cable': 'Power Cable',
  'Additional Items': 'Additional Items',
  Weight: 'Weight',
  'Acquired From': 'Acquired From',
  'Offer Price': 'Offer Amount',
  'Retail Price': 'Retail Price',
  'Original Owner?': 'Original Owner',
  'Exposure to Smoke?': 'Smoke Exposure',
  'Pick Up #': 'Pick Up #',
};

// Fields never touched even though they share a name with a Listings column: SKU is the match
// key (set only on create, never patched), and these are deliberately left for a later pass.
const NEVER_PATCH = new Set(['SKU']);

export interface SbRecord {
  id: string;
  fields: Record<string, unknown>;
}

export interface MirrorRecord {
  recordId: string;
  sku: string;
  fields: Record<string, unknown>;
}

export interface RowPlan {
  sbRecordId: string;
  sku: string;
  action: 'create' | 'update' | 'unchanged' | 'skip-no-sku' | 'skip-duplicate-sku';
  targetRecordId?: string;
  changes: Record<string, { from: unknown; to: unknown }>;
  createFields?: Record<string, unknown>;
}

export interface SyncPlan {
  rows: RowPlan[];
  summary: {
    total: number;
    creates: number;
    updates: number;
    unchanged: number;
    skippedNoSku: number;
    skippedDuplicateSku: number;
  };
}

export function extractSku(fields: Record<string, unknown>): string {
  const raw = fields['SKU'];
  const text = raw && typeof raw === 'object' && 'text' in (raw as Record<string, unknown>)
    ? (raw as Record<string, unknown>).text
    : raw;
  return typeof text === 'string' ? text.trim() : '';
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${[...value].map(stable).sort().join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

function isBlank(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/**
 * Builds the sync plan for one SB Inventory record against the Listings mirror: never writes
 * anything, just decides what would change. Blank SB values never overwrite an existing value --
 * they are treated as "SB has nothing to say about this field", not as "clear it".
 */
export function planSbInventorySync(sbRecords: SbRecord[], mirrorByKey: Map<string, MirrorRecord>): SyncPlan {
  const rows: RowPlan[] = [];

  // A SKU that appears more than once in SB is ambiguous -- which record is "the" item? Skip every
  // occurrence of it rather than arbitrarily picking whichever one the API happened to return first.
  const skuCounts = new Map<string, number>();
  for (const record of sbRecords) {
    const sku = extractSku(record.fields);
    if (sku) skuCounts.set(sku, (skuCounts.get(sku) ?? 0) + 1);
  }

  for (const record of sbRecords) {
    const sku = extractSku(record.fields);
    if (!sku) {
      rows.push({ sbRecordId: record.id, sku: '', action: 'skip-no-sku', changes: {} });
      continue;
    }
    if ((skuCounts.get(sku) ?? 0) > 1) {
      rows.push({ sbRecordId: record.id, sku, action: 'skip-duplicate-sku', changes: {} });
      continue;
    }

    const existing = mirrorByKey.get(sku);
    if (!existing) {
      const createFields: Record<string, unknown> = {};
      for (const [sbName, destName] of Object.entries(FIELD_MAP)) {
        const value = record.fields[sbName];
        if (!isBlank(value)) createFields[destName] = value;
      }
      rows.push({ sbRecordId: record.id, sku, action: 'create', changes: {}, createFields });
      continue;
    }

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [sbName, destName] of Object.entries(FIELD_MAP)) {
      if (NEVER_PATCH.has(destName)) continue;
      const incoming = record.fields[sbName];
      if (isBlank(incoming)) continue;
      const current = existing.fields[destName];
      if (stable(current) === stable(incoming)) continue;
      changes[destName] = { from: current, to: incoming };
    }

    rows.push({
      sbRecordId: record.id,
      sku,
      action: Object.keys(changes).length > 0 ? 'update' : 'unchanged',
      targetRecordId: existing.recordId,
      changes,
    });
  }

  return {
    rows,
    summary: {
      total: rows.length,
      creates: rows.filter((r) => r.action === 'create').length,
      updates: rows.filter((r) => r.action === 'update').length,
      unchanged: rows.filter((r) => r.action === 'unchanged').length,
      skippedNoSku: rows.filter((r) => r.action === 'skip-no-sku').length,
      skippedDuplicateSku: rows.filter((r) => r.action === 'skip-duplicate-sku').length,
    },
  };
}

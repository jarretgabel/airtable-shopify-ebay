import pg from 'pg';
import { normalizeListings } from './normalizeSync.js';
import { newRecordId } from '../store/postgresListingStore.js';
import { planSbInventorySync, type MirrorRecord, type RowPlan, type SbRecord } from './syncSbInventory.js';

// Usage: sync-sb-inventory-cli [plan|apply] [--confirm SYNC_SB_INVENTORY]
// Reads SB Inventory from Airtable (GET only -- never writes to Airtable) and syncs Status and
// content fields into the Postgres mirror of the production Listings table, matched by SKU.
// Default is a dry run; --apply --confirm SYNC_SB_INVENTORY is required to write.
const SB_BASE_ID = 'appjQj8FQfFZ2ogMz';
const SB_TABLE_ID = 'tblirsoRIFPDMHxb0';
const PRODUCTION_BASE_ID = 'apprsAm2FOohEmL2u';
const LISTINGS_TABLE_ID = 'tbl0K0nFQL64jQMx8';
const APPLY_CONFIRM_TOKEN = 'SYNC_SB_INVENTORY';

const command = process.argv[2] === 'apply' ? 'apply' : 'plan';
const confirmIndex = process.argv.indexOf('--confirm');
const confirmToken = confirmIndex >= 0 ? process.argv[confirmIndex + 1] : undefined;

if (command === 'apply' && confirmToken !== APPLY_CONFIRM_TOKEN) {
  console.error(`apply requires --confirm ${APPLY_CONFIRM_TOKEN}`);
  process.exit(1);
}

const apiKey = process.env.AIRTABLE_API_KEY?.trim();
if (!apiKey) {
  console.error('AIRTABLE_API_KEY is required.');
  process.exit(1);
}
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is required.');
  process.exit(1);
}

const useTls = !/^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)/.test(connectionString);
const client = new pg.Client({ connectionString, ssl: useTls ? { rejectUnauthorized: false } : false });

// Deliberately bypasses the shared Airtable client (and its AIRTABLE_DISABLED guard, which exists
// to keep the live app's runtime from ever calling Airtable): this is a one-off, read-only pull,
// GET requests only, same pattern as compare-airtable-cli.ts.
async function readSbInventory(): Promise<SbRecord[]> {
  const records: SbRecord[] = [];
  let offset = '';
  do {
    const url = `https://api.airtable.com/v0/${SB_BASE_ID}/${SB_TABLE_ID}?pageSize=100${offset ? `&offset=${encodeURIComponent(offset)}` : ''}`;
    let response = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    for (let attempt = 0; response.status === 429 && attempt < 5; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 30_000));
      response = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    }
    if (!response.ok) throw new Error(`Airtable ${SB_TABLE_ID} returned ${response.status}: ${await response.text()}`);
    const page = (await response.json()) as { records: SbRecord[]; offset?: string };
    records.push(...page.records);
    offset = page.offset ?? '';
    await new Promise((resolve) => setTimeout(resolve, 250));
  } while (offset);
  return records;
}

function printRow(row: RowPlan): void {
  if (row.action === 'create') {
    console.log(`  CREATE sku=${row.sku} fields=${Object.keys(row.createFields ?? {}).join(', ')}`);
  } else if (row.action === 'update') {
    const summary = Object.entries(row.changes).map(([field, { from, to }]) => `${field}: ${JSON.stringify(from)} -> ${JSON.stringify(to)}`);
    console.log(`  UPDATE sku=${row.sku} record=${row.targetRecordId}\n    ${summary.join('\n    ')}`);
  }
}

try {
  await client.connect();

  console.log('Reading SB Inventory from Airtable (read-only)...');
  const sbRecords = await readSbInventory();
  console.log(`SB Inventory: ${sbRecords.length} records`);

  const mirrorRows = (await client.query<{ record_id: string; sku: string | null; fields: Record<string, unknown> }>(
    `SELECT record_id, sku, fields FROM records
     WHERE base_id = $1 AND table_id = $2 AND deleted_at IS NULL AND sku IS NOT NULL`,
    [PRODUCTION_BASE_ID, LISTINGS_TABLE_ID],
  )).rows;
  const mirrorByKey = new Map<string, MirrorRecord>(
    mirrorRows.map((row) => [row.sku as string, { recordId: row.record_id, sku: row.sku as string, fields: row.fields }]),
  );
  console.log(`Listings mirror: ${mirrorByKey.size} rows with a SKU`);

  const plan = planSbInventorySync(sbRecords, mirrorByKey);
  console.log(
    `\n${command === 'apply' ? 'APPLY' : 'DRY RUN'} creates=${plan.summary.creates} updates=${plan.summary.updates} ` +
      `unchanged=${plan.summary.unchanged} skipped-no-sku=${plan.summary.skippedNoSku} skipped-duplicate-sku=${plan.summary.skippedDuplicateSku}`,
  );

  const actionable = plan.rows.filter((row) => row.action === 'create' || row.action === 'update');
  for (const row of actionable.slice(0, command === 'apply' ? actionable.length : 25)) printRow(row);
  if (command !== 'apply' && actionable.length > 25) console.log(`  ... and ${actionable.length - 25} more`);

  if (command !== 'apply') {
    console.log('\nDry run only -- nothing written. Re-run with apply --confirm SYNC_SB_INVENTORY to write.');
  } else {
    let created = 0;
    let updated = 0;
    let failed = 0;
    for (const row of actionable) {
      try {
        if (row.action === 'create') {
          await client.query(
            `INSERT INTO records (base_id, table_id, record_id, fields, source_created_at, synced_at)
             VALUES ($1, $2, $3, $4::jsonb, now(), now())`,
            [PRODUCTION_BASE_ID, LISTINGS_TABLE_ID, newRecordId(), JSON.stringify(row.createFields ?? {})],
          );
          created += 1;
        } else {
          const patch = Object.fromEntries(Object.entries(row.changes).map(([field, { to }]) => [field, to]));
          await client.query(
            `UPDATE records SET fields = fields || $3::jsonb, synced_at = now()
             WHERE base_id = $1 AND table_id = $2 AND record_id = $4 AND deleted_at IS NULL`,
            [PRODUCTION_BASE_ID, LISTINGS_TABLE_ID, JSON.stringify(patch), row.targetRecordId],
          );
          updated += 1;
        }
      } catch (error) {
        failed += 1;
        console.error(`  FAILED sku=${row.sku}: ${error instanceof Error ? error.message : error}`);
      }
    }
    console.log(`\nApplied: created=${created} updated=${updated} failed=${failed}`);
    console.log('Updating items, contacts and listings:', await normalizeListings(client, PRODUCTION_BASE_ID, LISTINGS_TABLE_ID));
  }
} finally {
  await client.end();
}

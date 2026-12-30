import pg from 'pg';
import { planTableCopy, saveTableCopy, type AirtableRow, type AirtableTable, type CopyPlan } from './airtableCopy.js';

// Usage: copy-airtable-cli [--apply --confirm COPY_AIRTABLE]
// Copies four tables of the StereoBuyers base into airtable_copy. GET requests only: Airtable is never written.
// Dry run by default. Safe to rerun: it adds new records and refreshes changed ones. Needs DATABASE_URL and AIRTABLE_API_KEY.
const BASE_ID = 'appjQj8FQfFZ2ogMz';
// RAV Demo, Tubes, SB Cables and the test table are left out on purpose (tracker #110).
const TABLES: AirtableTable[] = [
  { id: 'tbllTbzdodMgCgCrs', name: 'Quote Requests' },
  { id: 'tblirsoRIFPDMHxb0', name: 'SB Inventory' },
  { id: 'tblDWojmQTywRZYQm', name: 'Quotes and Receipts' },
  { id: 'tblsiKC3ZpyBku47L', name: 'Mailing List' },
];
const CONFIRM_TOKEN = 'COPY_AIRTABLE';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const connectionString = process.env.DATABASE_URL?.trim();
const apiKey = process.env.AIRTABLE_API_KEY?.trim();
if (!connectionString || !apiKey) {
  console.error('DATABASE_URL and AIRTABLE_API_KEY are required.');
  process.exit(1);
}
if (apply && args[args.indexOf('--confirm') + 1] !== CONFIRM_TOKEN) {
  console.error(`--apply requires --confirm ${CONFIRM_TOKEN}`);
  process.exit(1);
}

async function readAirtable<T>(path: string): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(`https://api.airtable.com/v0/${path}`, { headers: { Authorization: `Bearer ${apiKey}` } });
    if (response.ok) {
      await new Promise((resolve) => setTimeout(resolve, 220));
      return (await response.json()) as T;
    }
    if (response.status !== 429 || attempt >= 5) throw new Error(`Airtable ${path.split('?')[0]} returned ${response.status}`);
    await new Promise((resolve) => setTimeout(resolve, 30_000));
  }
}

async function readRows(tableId: string): Promise<AirtableRow[]> {
  const rows: AirtableRow[] = [];
  let offset: string | undefined;
  do {
    const page = await readAirtable<{ records: AirtableRow[]; offset?: string }>(`${BASE_ID}/${tableId}?pageSize=100${offset ? `&offset=${encodeURIComponent(offset)}` : ''}`);
    rows.push(...page.records);
    offset = page.offset;
  } while (offset);
  return rows;
}

const useTls = !/^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)/.test(connectionString);
const client = new pg.Client({ connectionString, ssl: useTls ? { rejectUnauthorized: false } : false });

try {
  const read: Array<{ table: AirtableTable; rows: AirtableRow[] }> = [];
  for (const table of TABLES) read.push({ table, rows: await readRows(table.id) });

  await client.connect();
  await client.query('BEGIN');
  const plans: CopyPlan[] = [];
  for (const { table, rows } of read) plans.push(await planTableCopy(client, BASE_ID, table, rows));
  if (apply) for (const plan of plans) await saveTableCopy(client, BASE_ID, plan);
  await client.query(apply ? 'COMMIT' : 'ROLLBACK');

  console.log(apply ? 'Saved to airtable_copy:' : 'Dry run, nothing saved. Would save to airtable_copy:');
  for (const { table, added, changed, same, goneIds } of plans) {
    console.log(`  ${table.name}: ${added.length} new, ${changed.length} changed, ${same} the same, ${goneIds.length} no longer in Airtable`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}

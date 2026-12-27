import pg from 'pg';
import { readMirrorListings } from './normalizeApply.js';
import { findNormalizeDrift, normalizeListings } from './normalizeSync.js';

const LISTINGS_TABLE = 'tbl0K0nFQL64jQMx8';

// Usage: normalize-cli --base appXXXX [--table tblXXXX] [--apply]
// App saves keep items, contacts and listings current. This checks them against records and repairs what direct SQL left behind.
// The default dry run writes nothing; --apply updates only the rows that drifted.
function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const baseId = arg('base');
const tableId = arg('table') ?? LISTINGS_TABLE;
const apply = process.argv.includes('--apply');
const connectionString = process.env.DATABASE_URL;
if (!baseId || !connectionString) {
  console.error('--base and DATABASE_URL are required.');
  process.exit(1);
}

const useTls = !/^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)/.test(connectionString);
const client = new pg.Client({ connectionString, ssl: useTls ? { rejectUnauthorized: false } : false });

try {
  await client.connect();
  console.log(`${apply ? 'APPLY' : 'DRY RUN'} base=${baseId} table=${tableId}`);
  if (apply) console.log(await normalizeListings(client, baseId, tableId));
  const { recordIds, ...drift } = await findNormalizeDrift(client, await readMirrorListings(client, baseId, tableId));
  console.log(apply ? 'Drift left after applying:' : 'Drift --apply would fix:');
  console.log({ itemsOutOfDate: recordIds.length, ...drift });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}

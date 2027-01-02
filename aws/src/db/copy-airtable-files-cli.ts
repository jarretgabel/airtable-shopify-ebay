import { getMediaStoreFromEnv } from '../providers/media/mediaStore.js';
import type { AirtableRow } from './airtableCopy.js';
import { planFiles, saveFile, type RequestFiles } from './airtableFiles.js';
import { readAppContents } from './airtableInApp.js';
import { getPostgresPool } from './pool.js';

// Usage: copy-airtable-files-cli [--limit N] [--apply --confirm COPY_AIRTABLE_FILES]
// Copies the files of the Quote Requests and of the Quotes and Receipts in airtable_copy to the media bucket, with a row in airtable_copy_files for each. Run db:copy-airtable first.
// GET requests only: Airtable is never written. Dry run by default. Safe to stop and rerun: files already copied are skipped.
const BASE_ID = 'appjQj8FQfFZ2ogMz';
const CONFIRM_TOKEN = 'COPY_AIRTABLE_FILES';
const REQUESTS_AT_ONCE = 8;
const MAX_FAILURES = 20;

const args = process.argv.slice(2);
const option = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const apply = args.includes('--apply');
const limit = Number(option('--limit') ?? Infinity);
const apiKey = process.env.AIRTABLE_API_KEY?.trim();
const media = getMediaStoreFromEnv();
if (!process.env.DATABASE_URL?.trim() || !apiKey || !media) {
  console.error('DATABASE_URL, AIRTABLE_API_KEY and MEDIA_BUCKET are required.');
  process.exit(1);
}
if (apply && option('--confirm') !== CONFIRM_TOKEN) {
  console.error(`--apply requires --confirm ${CONFIRM_TOKEN}`);
  process.exit(1);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function withRetry<T>(task: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      if (attempt >= 4) throw error;
      await wait(attempt * 3000);
    }
  }
}

let nextRead = 0;
/** Links to files expire after about two hours, so each request is read again just before its files are copied. */
async function freshLinks(tableId: string, recordId: string): Promise<Map<string, string>> {
  // Airtable allows five reads a second.
  const turn = Math.max(Date.now(), nextRead);
  nextRead = turn + 250;
  await wait(turn - Date.now());
  const response = await fetch(`https://api.airtable.com/v0/${BASE_ID}/${tableId}/${recordId}`, {
    headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 429) await wait(30_000);
  if (!response.ok) throw new Error(`Airtable returned ${response.status}`);
  const { fields } = (await response.json()) as AirtableRow;
  const attachments = Object.values(fields).flatMap((value) => (Array.isArray(value) ? value : [])) as Array<{ id?: string; url?: string } | null>;
  return new Map(attachments.flatMap((file) => (file?.id && file.url ? [[file.id, file.url] as const] : [])));
}

async function download(url: string): Promise<Buffer> {
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`Download returned ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

const pool = getPostgresPool();
const failures: string[] = [];
let copied = 0;
let bytes = 0;

async function copyRequest({ recordId, tableId, files }: RequestFiles): Promise<void> {
  const links = await withRetry(() => freshLinks(tableId, recordId));
  for (const file of files) {
    try {
      const url = links.get(file.id);
      if (!url) throw new Error('no longer in Airtable');
      const { viewFailed } = await withRetry(async () => saveFile(pool, media!, { baseId: BASE_ID, tableId, recordId }, file, await download(url)));
      if (viewFailed) console.log(`  No JPG could be made of ${recordId} ${file.filename}; the original is saved.`);
      copied += 1;
      bytes += file.size;
      if (copied % 250 === 0) console.log(`  ${new Date().toLocaleTimeString()} ${copied} files, ${(bytes / 1e9).toFixed(1)} GB`);
    } catch (error) {
      failures.push(`${recordId} ${file.filename}: ${error instanceof Error ? error.message : error}`);
    }
  }
}

try {
  const client = await pool.connect();
  let plan: RequestFiles[];
  try {
    // In batches: the copy is too big to read within the pool's five-second limit.
    const ids = (await client.query(`SELECT record_id FROM airtable_copy WHERE base_id = $1 AND table_name IN ('Quote Requests', 'Quotes and Receipts') AND gone_at IS NULL ORDER BY record_id`, [BASE_ID])).rows.map((row) => row.record_id as string);
    const rows = [];
    for (let from = 0; from < ids.length; from += 200) {
      rows.push(...(await client.query('SELECT record_id, table_id, fields FROM airtable_copy WHERE base_id = $1 AND record_id = ANY ($2) ORDER BY record_id', [BASE_ID, ids.slice(from, from + 200)])).rows);
    }
    const done = (await client.query('SELECT attachment_id FROM airtable_copy_files')).rows.map((row) => row.attachment_id as string);
    plan = planFiles(rows.map((row) => ({ id: row.record_id, tableId: row.table_id, createdTime: '', fields: row.fields })), new Set(done), await readAppContents(client)).slice(0, limit);
    console.log(`Copied before: ${done.length} files.`);
  } finally {
    client.release();
  }
  const files = plan.flatMap((request) => request.files);
  console.log(`${apply ? 'Copying' : 'Dry run, nothing saved. Would copy'} ${files.length} files (${(files.reduce((sum, file) => sum + file.size, 0) / 1e9).toFixed(1)} GB) from ${plan.length} requests.`);
  if (apply) {
    const queue = [...plan];
    await Promise.all(Array.from({ length: REQUESTS_AT_ONCE }, async () => {
      for (let next = queue.shift(); next && failures.length < MAX_FAILURES; next = queue.shift()) {
        const { recordId } = next;
        await copyRequest(next).catch((error: unknown) => failures.push(`${recordId}: ${error instanceof Error ? error.message : error}`));
      }
    }));
    console.log(`Copied ${copied} files (${(bytes / 1e9).toFixed(1)} GB). ${failures.length} failed${failures.length ? `:\n  ${failures.join('\n  ')}` : '.'}`);
    if (failures.length > 0) process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}

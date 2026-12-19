import dotenv from 'dotenv';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { getPostgresPool } from '../aws/src/db/pool.js';
import { getConfiguredRecords, updateConfiguredRecord } from '../aws/src/store/index.js';
import { isHostedWorkflowImageUrl } from '../aws/src/shared/contracts/listingImageUrls.js';
import { getIncludedWorkflowImages, parseWorkflowImageMetadata } from '../aws/src/shared/workflowImages.js';

dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env' });
for (const [key, value] of Object.entries(process.env)) {
  if (key.startsWith('VITE_AIRTABLE_') && !process.env[key.replace('VITE_', '')]) process.env[key.replace('VITE_', '')] = value;
}

// Removes old Airtable attachment links from the Images field. Listing images come only from S3
// (Workflow Image Metadata JSON); the Airtable links no longer load. Reads and writes the Postgres database in DATABASE_URL.
// A record is changed only if it has at least one included, non-intake S3 image; others are listed for a person.
// S3 links already in Images are kept.
// Usage (default is a read-only report):
//   npm run listings:clear-airtable-image-links                         report only, writes tmp/airtable-image-links-report-*.csv
//   npm run listings:clear-airtable-image-links -- --apply --limit 5    canary: clear the first 5 planned records
//   npm run listings:clear-airtable-image-links -- --apply              clear all planned records
//   npm run listings:clear-airtable-image-links -- --restore <backup> [--apply]  undo (report-only unless --apply)
const SOURCE = 'used-gear-workflow';
const FIELDS = ['SKU', 'Workflow Status', 'Images', 'Workflow Image Metadata JSON'];
const READ_PAGE_SIZE = 250;
const WRITE_DELAY_MS = 100;
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const csv = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type ListingRecord = { id: string; fields: Record<string, unknown> };
type Backup = { id: string; Images: unknown };
type Plan = { record: ListingRecord; action: 'clear' | 'review:no-s3-copy'; dead: number; kept: unknown[]; s3Images: number };

async function loadRecords(): Promise<ListingRecord[]> {
  const records: ListingRecord[] = [];
  for (let offset = 0; ; offset += READ_PAGE_SIZE) {
    const page = await getConfiguredRecords(SOURCE, { fields: FIELDS, maxRecords: READ_PAGE_SIZE, offset });
    records.push(...page);
    if (page.length < READ_PAGE_SIZE) return records;
  }
}

function parseAttachments(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function attachmentUrl(attachment: unknown): string {
  if (typeof attachment === 'string') return attachment;
  const url = attachment && typeof attachment === 'object' ? (attachment as Record<string, unknown>).url : undefined;
  return typeof url === 'string' ? url : '';
}

function planRecord(record: ListingRecord): Plan | null {
  const attachments = parseAttachments(record.fields.Images);
  const kept = attachments.filter((attachment) => isHostedWorkflowImageUrl(attachmentUrl(attachment)));
  const dead = attachments.length - kept.length;
  if (dead === 0) return null;
  const s3Images = getIncludedWorkflowImages(parseWorkflowImageMetadata(record.fields['Workflow Image Metadata JSON']))
    .filter((image) => image.sourceStage !== 'intake' && isHostedWorkflowImageUrl(image.url)).length;
  return { record, action: s3Images > 0 ? 'clear' : 'review:no-s3-copy', dead, kept, s3Images };
}

async function clearLinks(): Promise<void> {
  const records = await loadRecords();
  const plans = records.map(planRecord).filter((plan): plan is Plan => plan !== null);
  const counts: Record<string, number> = { records: records.length, withAirtableLinks: plans.length };
  const byStatus: Record<string, number> = {};
  const rows = ['recordId,sku,workflowStatus,action,airtableLinks,s3LinksKeptInImages,includedS3Images'];
  for (const plan of plans) {
    counts[plan.action] = (counts[plan.action] ?? 0) + 1;
    counts.airtableLinks = (counts.airtableLinks ?? 0) + plan.dead;
    const status = String(plan.record.fields['Workflow Status'] ?? '');
    if (plan.action === 'clear') byStatus[status] = (byStatus[status] ?? 0) + 1;
    rows.push([plan.record.id, plan.record.fields.SKU, status, plan.action, plan.dead, plan.kept.length, plan.s3Images].map(csv).join(','));
  }
  mkdirSync('tmp', { recursive: true });
  const reportPath = `tmp/airtable-image-links-report-${stamp}.csv`;
  writeFileSync(reportPath, `${rows.join('\n')}\n`);
  console.log(JSON.stringify(counts, null, 2));
  console.log('Records to clear, by Workflow Status:', JSON.stringify(byStatus, null, 2));
  console.log(`Report: ${reportPath}`);

  if (!flag('--apply')) {
    console.log('\nDry run: nothing was written. Re-run with --apply (optionally --limit N) to write.');
    return;
  }

  const limit = Number(option('--limit') ?? Infinity);
  const batch = plans.filter((plan) => plan.action === 'clear').slice(0, limit);
  const backupPath = `tmp/airtable-image-links-backup-${stamp}.json`;
  writeFileSync(backupPath, JSON.stringify(batch.map((plan): Backup => ({ id: plan.record.id, Images: plan.record.fields.Images }))));
  console.log(`Backup of ${batch.length} original Images values: ${backupPath}`);
  let written = 0;
  for (const plan of batch) {
    const saved = await updateConfiguredRecord(SOURCE, plan.record.id, { Images: plan.kept.length > 0 ? plan.kept : null });
    if (parseAttachments(saved.fields.Images).length !== plan.kept.length) {
      throw new Error(`Verification failed on ${plan.record.id}: Images still holds Airtable links. Stopped after ${written} records.`);
    }
    written += 1;
    await sleep(WRITE_DELAY_MS);
  }
  console.log(`Cleared and verified ${written} records. Undo with: npm run listings:clear-airtable-image-links -- --restore ${backupPath} --apply`);
}

async function restore(file: string): Promise<void> {
  const originals = JSON.parse(readFileSync(file, 'utf8')) as Backup[];
  const current = new Map((await loadRecords()).map((record) => [record.id, record.fields.Images]));
  const counts = { restore: 0, 'already-restored': 0, 'changed-since-cleanup': 0, missing: 0 };
  const restorable: Backup[] = [];
  for (const original of originals) {
    if (!current.has(original.id)) { counts.missing += 1; continue; }
    const now = parseAttachments(current.get(original.id));
    if (JSON.stringify(current.get(original.id) ?? null) === JSON.stringify(original.Images ?? null)) { counts['already-restored'] += 1; continue; }
    // Only records still holding exactly what the cleanup left (no Airtable links) are restored; later edits are left alone.
    if (now.some((attachment) => !isHostedWorkflowImageUrl(attachmentUrl(attachment)))) { counts['changed-since-cleanup'] += 1; continue; }
    counts.restore += 1;
    restorable.push(original);
  }
  console.log(JSON.stringify(counts, null, 2));
  if (!flag('--apply')) {
    console.log('Report only: nothing was written. Add --apply to restore.');
    return;
  }
  for (const original of restorable) {
    await updateConfiguredRecord(SOURCE, original.id, { Images: original.Images ?? null });
    await sleep(WRITE_DELAY_MS);
  }
  console.log(`Restored ${restorable.length} records.`);
}

async function main(): Promise<void> {
  const restoreFile = option('--restore');
  if (flag('--restore') && !restoreFile) throw new Error('Usage: npm run listings:clear-airtable-image-links -- --restore <backup.json> [--apply]');
  if (restoreFile) await restore(restoreFile);
  else await clearLinks();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}).finally(() => getPostgresPool().end());

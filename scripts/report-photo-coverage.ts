import dotenv from 'dotenv';
import { mkdirSync, writeFileSync } from 'node:fs';
import { getPostgresPool } from '../aws/src/db/pool.js';
import { getConfiguredRecords } from '../aws/src/store/index.js';
import { classifyListingPhotos, type ListingPhotoBucket } from '../aws/src/shared/workflowImages.js';

dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env' });
for (const [key, value] of Object.entries(process.env)) {
  if (key.startsWith('VITE_AIRTABLE_') && !process.env[key.replace('VITE_', '')]) process.env[key.replace('VITE_', '')] = value;
}

// Read-only report: which records have no publishable S3 listing photo, grouped by Workflow Status.
// Reads the Postgres database in DATABASE_URL; writes nothing to it.
// Usage: npm run listings:photo-coverage   (summary to stdout, per-record CSV in tmp/photo-coverage-*.csv)
// Buckets (classifyListingPhotos in aws/src/shared/workflowImages.ts, also used to warn before publishing):
//   publishable      at least one included, finished (processed or non-original photos-stage) S3 photo
//   unfinished-only  publishes, but only testing-stage shots or originals (the publish rule's fallback)
//   none-included    has non-intake S3 photos, none marked for the listing
//   intake-only      only intake photos (never published)
//   no-s3-images     image metadata exists but no link is on S3
//   no-images        no image metadata at all
const SOURCE = 'used-gear-workflow';
const FIELDS = ['SKU', 'Workflow Status', 'Workflow Image Metadata JSON'];
const READ_PAGE_SIZE = 250;
const csv = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;

type ListingRecord = { id: string; fields: Record<string, unknown> };
type Bucket = ListingPhotoBucket;

async function loadRecords(): Promise<ListingRecord[]> {
  const records: ListingRecord[] = [];
  for (let offset = 0; ; offset += READ_PAGE_SIZE) {
    const page = await getConfiguredRecords(SOURCE, { fields: FIELDS, maxRecords: READ_PAGE_SIZE, offset });
    records.push(...page);
    if (page.length < READ_PAGE_SIZE) return records;
  }
}

function skuText(raw: unknown): string {
  if (raw && typeof raw === 'object') {
    const text = (raw as Record<string, unknown>).text;
    return typeof text === 'string' ? text : '';
  }
  return raw == null ? '' : String(raw);
}

async function main(): Promise<void> {
  const records = await loadRecords();
  const byStatus: Record<string, Partial<Record<Bucket, number>>> = {};
  const rows = ['recordId,sku,workflowStatus,bucket,images,s3Images,publishable'];
  for (const record of records) {
    const status = String(record.fields['Workflow Status'] ?? '') || '(blank)';
    const result = classifyListingPhotos(record.fields['Workflow Image Metadata JSON']);
    const counts = (byStatus[status] ??= {});
    counts[result.bucket] = (counts[result.bucket] ?? 0) + 1;
    rows.push([record.id, skuText(record.fields.SKU), status, result.bucket, result.images, result.s3Images, result.publishable].map(csv).join(','));
  }
  mkdirSync('tmp', { recursive: true });
  const reportPath = `tmp/photo-coverage-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
  writeFileSync(reportPath, `${rows.join('\n')}\n`);
  console.log(`Records: ${records.length}`);
  console.log('By Workflow Status:', JSON.stringify(byStatus, null, 2));
  console.log(`Report: ${reportPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}).finally(() => getPostgresPool().end());

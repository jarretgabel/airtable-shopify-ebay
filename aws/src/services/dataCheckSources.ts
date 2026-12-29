import { gunzipSync, gzipSync } from 'node:zlib';
import type { Queryable } from '../db/sellersSummary.js';
import { getForms, getFormSubmissions, listFormWebhooks, type JotFormSubmission } from '../providers/jotform/client.js';
import { jotFormTime, toCheckedItem, type CheckedItem } from './dataCheck.js';
import type { DataCheckState } from './dataCheckRun.js';

const PAGE = 100;
const MAX_PAGES = 20;
const STATE_KEY = 'data-check/latest.json.gz';
const WEBHOOK_PATH = '/api/hooks/jotform/submissions/';

export async function loadItems(db: Queryable): Promise<CheckedItem[]> {
  const { rows } = await db.query(
    `SELECT record_id AS "recordId", fields->'SKU' AS sku, fields->'Make' AS make, fields->'Model' AS model,
       fields->'JotForm Submission ID' AS "submissionId", fields->'Workflow Image Metadata JSON' AS photos
     FROM records WHERE deleted_at IS NULL AND (fields ? 'Workflow Image Metadata JSON' OR fields ? 'JotForm Submission ID')`,
  );
  return rows.map(toCheckedItem);
}

export async function findKnownSubmissions(db: Queryable, submissionIds: string[]): Promise<Set<string>> {
  const { rows } = await db.query(`SELECT fields->>'JotForm Submission ID' AS id FROM records WHERE fields->>'JotForm Submission ID' = ANY ($1)`, [submissionIds]);
  return new Set(rows.map((row) => String(row.id)));
}

/** Recent requests from every form whose webhook sends to this app, so no form id has to be configured. */
export async function loadSubmissions(since: number, api = { getForms, getFormSubmissions, listFormWebhooks }): Promise<JotFormSubmission[]> {
  const forms = (await api.getForms({ limit: 100 })).filter((form) => form.status === 'ENABLED');
  const connected: string[] = [];
  for (const form of forms) {
    if ((await api.listFormWebhooks(form.id)).some((hook) => hook.webhookUrl.includes(WEBHOOK_PATH))) connected.push(form.id);
  }
  if (connected.length === 0) throw new Error('No JotForm form sends its requests to Signal Path.');

  const recent: JotFormSubmission[] = [];
  for (const formId of connected) {
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const batch = await api.getFormSubmissions(formId, { limit: PAGE, offset: page * PAGE, orderby: 'created_at', direction: 'DESC' });
      const wanted = batch.filter((submission) => jotFormTime(submission.created_at) >= since);
      recent.push(...wanted);
      if (batch.length < PAGE || wanted.length < batch.length) break;
    }
  }
  return recent;
}

export async function listPhotoFiles(bucket: string): Promise<Set<string>> {
  const { S3Client, paginateListObjectsV2 } = await import('@aws-sdk/client-s3');
  const files = new Set<string>();
  for await (const page of paginateListObjectsV2({ client: new S3Client({}) }, { Bucket: bucket, Prefix: 'used-gear-workflow/' })) {
    for (const { Key, Size } of page.Contents ?? []) if (Key && Size) files.add(Key);
  }
  return files;
}

/** Yesterday's photo list, kept next to the nightly backups in the private bucket. */
export function createStateStore(bucket: string) {
  return {
    async read(): Promise<DataCheckState | null> {
      const { S3Client, GetObjectCommand } = await import('@aws-sdk/client-s3');
      try {
        const result = await new S3Client({}).send(new GetObjectCommand({ Bucket: bucket, Key: STATE_KEY }));
        return JSON.parse(gunzipSync(await result.Body!.transformToByteArray()).toString('utf8')) as DataCheckState;
      } catch (error) {
        if ((error as { name?: string }).name === 'NoSuchKey') return null;
        throw error;
      }
    },
    async save(state: DataCheckState): Promise<void> {
      const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
      await new S3Client({}).send(new PutObjectCommand({ Bucket: bucket, Key: STATE_KEY, Body: gzipSync(JSON.stringify(state)), ServerSideEncryption: 'AES256' }));
    },
  };
}

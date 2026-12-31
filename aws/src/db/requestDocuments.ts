import { createHash } from 'node:crypto';
import { CRM_MEDIA_PREFIX, type MediaStore } from '../providers/media/mediaStore.js';
import { safeSegment } from '../providers/media/workflowImageArchive.js';
import type { Queryable } from './sellersSummary.js';

export interface RequestDocument { filename: string; contentType: string; bytes: number; url: string }

/** Long enough to read a request without the links going dead. */
const VIEW_SECONDS = 3600;

/** Every item of a request shares its documents, so they are kept under the request's own ID. */
export function requestIdOfSubmission(submissionId: string): string {
  return submissionId.trim().replace(/-slot\d+$/, '');
}

export function documentSourceId(url: string): string {
  return createHash('sha256').update(url).digest('hex').slice(0, 20);
}

export function documentFilename(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '').trim() || 'document';
  } catch {
    return 'document';
  }
}

/**
 * Stores the file, then its row, so a row never exists without its file. Saving the same source again changes nothing.
 * The source is a JotForm link, or the upload key of a file from our own form, which comes with its filename.
 */
export async function saveRequestDocument(
  db: Queryable, media: MediaStore, submissionId: string, document: { sourceUrl: string; filename?: string; body: Buffer; contentType: string },
): Promise<void> {
  const requestId = requestIdOfSubmission(submissionId);
  const sourceId = documentSourceId(document.sourceUrl);
  const filename = document.filename ?? documentFilename(document.sourceUrl);
  // Under the prefix the public media route refuses to serve: these are customers' own documents.
  const key = `${CRM_MEDIA_PREFIX}request-documents/${safeSegment(requestId, 'unknown')}/${sourceId}-${safeSegment(filename, 'document').slice(-80)}`;
  await media.put(key, document.body, document.contentType);
  await db.query(
    `INSERT INTO request_documents (submission_id, source_id, filename, content_type, bytes, s3_key)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (submission_id, source_id) DO NOTHING`,
    [requestId, sourceId, filename, document.contentType, document.body.length, key],
  );
}

/** The documents of the request an item came from, with private links that expire. */
export async function listRequestDocuments(db: Queryable, media: MediaStore | null, recordId: string): Promise<RequestDocument[]> {
  const item = await db.query(`SELECT fields->>'JotForm Submission ID' AS submission_id FROM records WHERE record_id = $1 AND deleted_at IS NULL`, [recordId]);
  const submissionId = String(item.rows[0]?.submission_id ?? '');
  if (!submissionId) return [];
  const { rows } = await db.query(
    'SELECT filename, content_type, bytes, s3_key FROM request_documents WHERE submission_id = $1 ORDER BY created_at, filename',
    [requestIdOfSubmission(submissionId)],
  );
  if (rows.length === 0) return [];
  if (!media) throw new Error('MEDIA_BUCKET is required to open documents.');
  return Promise.all(rows.map(async (row) => ({
    filename: String(row.filename), contentType: String(row.content_type), bytes: Number(row.bytes), url: await media.signedUrl(String(row.s3_key), VIEW_SECONDS),
  })));
}

/** Which of these links have a saved document. */
export async function findSavedDocuments(db: Queryable, sourceIds: string[]): Promise<Set<string>> {
  const { rows } = await db.query('SELECT source_id FROM request_documents WHERE source_id = ANY ($1)', [sourceIds]);
  return new Set(rows.map((row) => String(row.source_id)));
}

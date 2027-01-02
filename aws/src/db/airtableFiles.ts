import type { ClientBase } from 'pg';
import { convertHeicToJpeg, isHeicImage } from '../providers/media/heicToJpeg.js';
import { CRM_MEDIA_PREFIX, type MediaStore } from '../providers/media/mediaStore.js';
import type { AirtableRow } from './airtableCopy.js';
import { requestIdOf, type AppContents } from './airtableInApp.js';

export interface AirtableFile {
  id: string;
  field: string;
  position: number;
  filename: string;
  type: string;
  size: number;
}
export interface RequestFiles { recordId: string; tableId: string; files: AirtableFile[] }

type Attachment = { id: string; filename?: string; type?: string; size?: number };
const isAttachment = (value: unknown): value is Attachment => (
  value !== null && typeof value === 'object' && 'id' in value && String(value.id).startsWith('att')
);

export function filesOf(fields: Record<string, unknown>): AirtableFile[] {
  return Object.entries(fields).flatMap(([field, value]) => (Array.isArray(value) ? value.filter(isAttachment) : []).map((file, position) => ({
    id: file.id, field, position, filename: file.filename ?? file.id, type: file.type || 'application/octet-stream', size: file.size ?? 0,
  })));
}

/** Under the prefix the public media route refuses to serve: these are customers' own photos and documents. */
export function storageKey(recordId: string, file: AirtableFile): string {
  const name = file.filename.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+/, '').slice(-80) || 'file';
  return `${CRM_MEDIA_PREFIX}airtable-requests/${recordId}/${file.id}-${name}`;
}

/** Files not copied yet. A request with any item in the app is left out, because its photos came in with it. */
export function planFiles(rows: Array<AirtableRow & { tableId: string }>, copiedIds: Set<string>, app: AppContents): RequestFiles[] {
  return rows
    .filter((row) => !app.itemsByRequest.has(requestIdOf(row)))
    .map((row) => ({ recordId: row.id, tableId: row.tableId, files: filesOf(row.fields).filter((file) => !copiedIds.has(file.id)) }))
    .filter((request) => request.files.length > 0);
}

/** Stores one file, then the row that points to it, so a row never exists without its file. */
export async function saveFile(
  db: Pick<ClientBase, 'query'>, media: MediaStore, source: { baseId: string; tableId: string; recordId: string }, file: AirtableFile, body: Buffer,
): Promise<{ viewFailed: boolean }> {
  if (body.length !== file.size) throw new Error(`${file.filename} is ${body.length} bytes, but Airtable says ${file.size}`);
  const key = storageKey(source.recordId, file);
  await media.put(key, body, file.type);
  let viewKey: string | null = null;
  let viewFailed = false;
  if (isHeicImage(body)) {
    // The original is already safe, so a photo that can't be converted is reported instead of stopping the copy.
    const jpeg = await convertHeicToJpeg(body).catch(() => null);
    viewFailed = jpeg === null;
    if (jpeg) {
      viewKey = `${key}.view.jpg`;
      await media.put(viewKey, jpeg, 'image/jpeg');
    }
  }
  await db.query(
    `INSERT INTO airtable_copy_files (attachment_id, base_id, table_id, record_id, field_name, position, filename, content_type, bytes, s3_key, view_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (attachment_id) DO NOTHING`,
    [file.id, source.baseId, source.tableId, source.recordId, file.field, file.position, file.filename, file.type, body.length, key, viewKey],
  );
  return { viewFailed };
}

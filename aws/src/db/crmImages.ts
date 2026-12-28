import type { Queryable } from './sellersSummary.js';

export interface CrmImage { id: string; storageKey: string; filename: string; uploadedBy: string | null; createdAt: string }

export async function listLeadImages(db: Queryable, leadId: string): Promise<CrmImage[]> {
  const result = await db.query(`SELECT id, storage_key, filename, uploaded_by, created_at FROM crm_images WHERE lead_id = $1 ORDER BY created_at, id`, [leadId]);
  return result.rows.map((row) => ({
    id: String(row.id), storageKey: String(row.storage_key), filename: String(row.filename),
    uploadedBy: row.uploaded_by == null ? null : String(row.uploaded_by), createdAt: new Date(row.created_at as string | Date).toISOString(),
  }));
}

/** Saving the same upload twice (a retry) keeps one row. */
export async function addLeadImage(
  db: Queryable, leadId: string, image: { storageKey: string; filename: string; contentType: string; sizeBytes: number }, by: string,
): Promise<void> {
  await db.query(
    `INSERT INTO crm_images (lead_id, storage_key, filename, content_type, size_bytes, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (storage_key) DO NOTHING`,
    [leadId, image.storageKey, image.filename, image.contentType, image.sizeBytes, by],
  );
}

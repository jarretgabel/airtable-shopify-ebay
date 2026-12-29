import type { CrmEntity } from './crmHistory.js';
import type { Queryable } from './sellersSummary.js';

export interface CrmImage { id: string; storageKey: string; filename: string; uploadedBy: string | null; createdAt: string }

/** A deal also shows the photos added to the lead it came from. */
const WHERE: Record<CrmEntity, string> = {
  lead: 'lead_id = $1',
  deal: 'deal_id = $1 OR lead_id = (SELECT lead_id FROM crm_deals WHERE id = $1)',
};

export async function listImages(db: Queryable, entity: CrmEntity, id: string): Promise<CrmImage[]> {
  const result = await db.query(`SELECT id, storage_key, filename, uploaded_by, created_at FROM crm_images WHERE ${WHERE[entity]} ORDER BY created_at, id`, [id]);
  return result.rows.map((row) => ({
    id: String(row.id), storageKey: String(row.storage_key), filename: String(row.filename),
    uploadedBy: row.uploaded_by == null ? null : String(row.uploaded_by), createdAt: new Date(row.created_at as string | Date).toISOString(),
  }));
}

/** Saving the same upload twice (a retry) keeps one row. */
export async function addImage(
  db: Queryable, entity: CrmEntity, id: string, image: { storageKey: string; filename: string; contentType: string; sizeBytes: number }, by: string,
): Promise<void> {
  await db.query(
    `INSERT INTO crm_images (${entity}_id, storage_key, filename, content_type, size_bytes, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (storage_key) DO NOTHING`,
    [id, image.storageKey, image.filename, image.contentType, image.sizeBytes, by],
  );
}

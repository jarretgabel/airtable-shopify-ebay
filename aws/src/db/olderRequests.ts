import type { MediaStore } from '../providers/media/mediaStore.js';
import { KEPT_CONTACT_ID, type Queryable } from './sellersSummary.js';

export interface OlderRequestFile { filename: string; isPhoto: boolean; url: string }
export interface OlderRequestGear { name: string; condition: string | null; notes: string | null; files: OlderRequestFile[] }
/** A quote request from before the app, with the seller's own photos and documents. */
export interface OlderRequest { id: string; sentAt: string | null; notes: string | null; gear: OlderRequestGear[] }

export const VIEW_SECONDS = 3600;
const MAX_REQUESTS = 50;
const SLOTS = Array.from({ length: 10 }, (_, index) => index + 1);

export const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** The first item's fields have no number: Brand, Brand 2, Brand 3. */
const slotField = (name: string, slot: number): string => (slot === 1 ? name : `${name} ${slot}`);

/** Which item on the request a file field belongs to: Picture, Picture 2, Pictures 3. */
function slotOf(fieldName: string): number {
  return Number(/ (\d+)$/.exec(fieldName)?.[1] ?? 1);
}

/** Every address of this contact, and of any contact merged into it. Null when there is no such contact. */
export async function contactEmails(db: Queryable, contactId: string): Promise<string[] | null> {
  const contacts = await db.query(
    `SELECT email, alternate_emails FROM contacts
     WHERE coalesce(merged_into, id) = (SELECT ${KEPT_CONTACT_ID} FROM contacts WHERE id = $1)`, [contactId],
  );
  if (contacts.rows.length === 0) return null;
  return contacts.rows.flatMap((row) => [row.email, ...((row.alternate_emails as string[] | null) ?? [])])
    .flatMap((email) => (text(email) ? [String(email).trim().toLowerCase()] : []));
}

/** Requests sent from any of these addresses. */
export async function listOlderRequests(db: Queryable, media: MediaStore | null, emails: string[]): Promise<OlderRequest[]> {
  if (emails.length === 0) return [];

  const { rows } = await db.query(
    `SELECT record_id, fields, airtable_created_at FROM airtable_copy
     WHERE table_name = 'Quote Requests' AND lower(trim(fields->>'Email')) = ANY ($1)
     ORDER BY airtable_created_at DESC NULLS LAST, record_id LIMIT ${MAX_REQUESTS}`, [emails],
  );
  if (rows.length === 0) return [];
  const files = await db.query(
    `SELECT record_id, field_name, filename, content_type, coalesce(view_key, s3_key) AS key FROM airtable_copy_files
     WHERE record_id = ANY ($1) ORDER BY field_name, position`, [rows.map((row) => row.record_id)],
  );
  if (files.rows.length > 0 && !media) throw new Error('MEDIA_BUCKET is required to show these files.');
  const links = await Promise.all(files.rows.map(async (row) => ({
    recordId: row.record_id,
    slot: slotOf(String(row.field_name)),
    file: { filename: String(row.filename), isPhoto: String(row.content_type).startsWith('image/'), url: await media!.signedUrl(String(row.key), VIEW_SECONDS) },
  })));

  return rows.map((row) => {
    const fields = row.fields as Record<string, unknown>;
    return {
      id: String(row.record_id),
      sentAt: row.airtable_created_at ? new Date(row.airtable_created_at as string | Date).toISOString() : null,
      notes: text(fields["Anything more you'd like us to know about the equipment?"]),
      gear: SLOTS.map((slot): OlderRequestGear => ({
        name: [text(fields[slotField('Brand', slot)]), text(fields[slotField('Model', slot)])].filter(Boolean).join(' '),
        condition: text(fields[slotField('Cosmetic Condition', slot)]),
        notes: text(fields[slotField('Any issues? Anything else included?', slot)]),
        files: links.filter((link) => link.recordId === row.record_id && link.slot === slot).map((link) => link.file),
      })).filter((gear) => gear.name || gear.files.length > 0).map((gear) => ({ ...gear, name: gear.name || 'Unnamed item' })),
    };
  });
}

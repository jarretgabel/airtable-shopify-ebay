import type { MediaStore } from '../providers/media/mediaStore.js';
import { VIEW_SECONDS, text, type OlderRequestFile } from './olderRequests.js';
import type { Queryable } from './sellersSummary.js';

export interface OlderQuoteItem { name: string; amount: number | null }
/** A quote or receipt from before the app. Most in Airtable only repeat the request, so those are left out. */
export interface OlderQuote {
  id: string; number: string | null; createdAt: string | null; method: string | null; pickupAt: string | null; paidBy: string | null;
  items: OlderQuoteItem[]; total: number | null; files: OlderRequestFile[];
}

const money = (value: string): number | null => {
  const amount = Number(value.replace(/[$,\s]/g, ''));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};

/** Airtable keeps the offer as one line per item: "VTL ST-85 ... $ 650.00". The amount can be blank. */
export function quoteItems(value: unknown): OlderQuoteItem[] {
  return (text(value) ?? '').split('\n').flatMap((line): OlderQuoteItem[] => {
    const match = /^(.*?)\s*\.\.\.\s*\$([\d,.\s]*)$/.exec(line.trim());
    const name = (match ? match[1] : line).trim();
    return name ? [{ name, amount: match ? money(match[2]) : null }] : [];
  });
}

const iso = (value: unknown): string | null => {
  const date = new Date(value as string | Date);
  return value && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
};

/** Quotes and receipts made for any of these addresses, newest first. */
export async function listOlderQuotes(db: Queryable, media: MediaStore | null, emails: string[]): Promise<OlderQuote[]> {
  if (emails.length === 0) return [];
  const { rows } = await db.query(
    `SELECT record_id, fields, airtable_created_at FROM airtable_copy
     WHERE table_name = 'Quotes and Receipts' AND lower(trim(fields->>'Email')) = ANY ($1)
       AND fields ?| ARRAY['Quick Quote', 'Receipt PDF', 'Payment Method']
     ORDER BY airtable_created_at DESC NULLS LAST, record_id`, [emails],
  );
  if (rows.length === 0) return [];
  const files = await db.query(
    `SELECT record_id, filename, content_type, coalesce(view_key, s3_key) AS key FROM airtable_copy_files
     WHERE record_id = ANY ($1) ORDER BY field_name, position`, [rows.map((row) => row.record_id)],
  );
  if (files.rows.length > 0 && !media) throw new Error('MEDIA_BUCKET is required to show these files.');
  return Promise.all(rows.map(async (row): Promise<OlderQuote> => {
    const fields = row.fields as Record<string, unknown>;
    const total = Number(fields['Items Offer Total']);
    return {
      id: String(row.record_id),
      number: fields['Receipt Number'] ? String(fields['Receipt Number']) : null,
      createdAt: iso(row.airtable_created_at),
      method: text(fields['Receipt Type']),
      pickupAt: iso(fields['Scheduled Pickup Time']),
      paidBy: text(fields['Payment Method']),
      items: quoteItems(fields['Quick Quote']),
      total: total > 0 ? total : null,
      files: await Promise.all(files.rows.filter((file) => file.record_id === row.record_id).map(async (file) => ({
        filename: String(file.filename), isPhoto: String(file.content_type).startsWith('image/'), url: await media!.signedUrl(String(file.key), VIEW_SECONDS),
      }))),
    };
  }));
}

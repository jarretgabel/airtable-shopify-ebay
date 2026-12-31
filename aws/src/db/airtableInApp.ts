import type { ClientBase } from 'pg';
import type { AirtableRow } from './airtableCopy.js';

const ITEM_SLOTS = ['', ...Array.from({ length: 9 }, (_, index) => ` ${index + 2}`)];

const emailOf = (value: unknown): string => String(value ?? '').trim().toLowerCase();

/** Airtable rounds the last digits of the Submission ID, but the request's page link has all of them. */
export function requestIdOf(row: AirtableRow): string {
  return /\d{16,20}/.exec(String(row.fields['Get Page URL'] ?? ''))?.[0] ?? '';
}

export interface AppContents {
  /** Items per JotForm request, trashed ones included. */
  itemsByRequest: Map<string, number>;
  /** Emails of contacts who are on the mailing list, or who left it: copying those again could put them back on. */
  mailingList: Set<string>;
}

export async function readAppContents(client: ClientBase): Promise<AppContents> {
  const requests = await client.query(
    `SELECT regexp_replace(fields->>'JotForm Submission ID', '-slot[0-9]+$', '') AS id, count(*)::int AS items
     FROM records WHERE fields->>'JotForm Submission ID' <> '' GROUP BY 1`,
  );
  const contacts = await client.query('SELECT email, alternate_emails FROM contacts WHERE mailing_list_opt_in OR mailing_list_left_at IS NOT NULL');
  return {
    itemsByRequest: new Map(requests.rows.map((row) => [row.id as string, row.items as number])),
    mailingList: new Set(contacts.rows.flatMap((row) => [row.email, ...(row.alternate_emails ?? [])]).map(emailOf).filter(Boolean)),
  };
}

/** A request with no ID, or with fewer items in the app than in Airtable, counts as missing. */
export function isRequestInApp(row: AirtableRow, app: AppContents): boolean {
  const items = ITEM_SLOTS.filter((slot) => row.fields[`Brand${slot}`] || row.fields[`Model${slot}`]).length;
  const inApp = app.itemsByRequest.get(requestIdOf(row));
  return inApp !== undefined && inApp >= items;
}

/** A contact who was never on the mailing list counts as missing, because the app doesn't know they joined. */
export function isOnAppMailingList(row: AirtableRow, app: AppContents): boolean {
  return app.mailingList.has(emailOf(row.fields.Email));
}

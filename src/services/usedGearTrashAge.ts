import type { AirtableRecord } from '@/types/airtable';

/** Trash items older than this are hidden from the Trash view by default. Nothing is ever deleted. */
export const TRASH_HIDE_AFTER_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;
/** When the item entered its current status (Unqualified, for Trash), from the Postgres status history. */
const TRASHED_AT_FIELD = 'Workflow Status Changed At';

/** Whether the item is known to have sat in Trash longer than the hide window. No recorded date means it stays visible. */
export function isTrashPastHideWindow(record: AirtableRecord, now: number = Date.now()): boolean {
  const raw = record.fields[TRASHED_AT_FIELD];
  const trashedAt = typeof raw === 'string' ? Date.parse(raw) : Number.NaN;
  return Number.isFinite(trashedAt) && now - trashedAt > TRASH_HIDE_AFTER_DAYS * DAY_MS;
}

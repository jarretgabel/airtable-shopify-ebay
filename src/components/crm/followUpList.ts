import type { CrmDueFollowUp } from '@/services/app-api/crm';

/**
 * Signal Path CRM: the Follow-ups page. Rows come from GET /crm/follow-ups/due, on a contact, lead or deal.
 * Marking one done is in useFollowUpDone.ts.
 */
export const CRM_FOLLOW_UPS_PATH = '/crm/follow-ups';

export interface FollowUpRow {
  id: string;
  /** Null for someone who isn't a saved contact. */
  contactId: string | null;
  name?: string | null;
  /** Null when we only have a phone number. */
  email: string | null;
  dealId?: string | null;
  leadKey?: string | null;
  /** The deal or lead it is about. */
  title?: string | null;
  /** A teammate's email. */
  owner?: string | null;
  dueAt: string;
  note: string | null;
}

export interface FollowUpBuckets {
  overdue: FollowUpRow[];
  today: FollowUpRow[];
  upcoming: FollowUpRow[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Whole calendar days between the due date and today, in the viewer's time zone (positive = late). */
export function daysLate(dueAt: string, now: Date): number {
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) return 0;
  return Math.round((startOfDay(now) - startOfDay(due)) / DAY_MS);
}

export function fromDue(rows: CrmDueFollowUp[]): FollowUpRow[] {
  return rows.map((row) => ({
    id: row.id, contactId: row.contactId, name: row.contactName ?? null, email: row.contactEmail, dealId: row.dealId ?? null, leadKey: row.leadKey ?? null,
    title: row.title ?? null, owner: row.owner ?? null, dueAt: row.dueAt, note: row.note,
  }));
}

/** Leaves out rows due after the next `days` whole days, in the viewer's time zone. */
export function dueWithin(rows: FollowUpRow[], now: Date, days: number): FollowUpRow[] {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days + 1).getTime();
  return rows.filter((row) => new Date(row.dueAt).getTime() < end);
}

/** The person, else what the deal or lead is about. */
export const followUpWho = (row: FollowUpRow): string => row.name?.trim() || row.email?.trim() || row.title?.trim() || 'Unknown contact';

/** Splits rows into overdue (before today), due today, and upcoming; each list oldest first, no repeats. */
export function bucketFollowUps(rows: FollowUpRow[], now: Date): FollowUpBuckets {
  const seen = new Set<string>();
  const buckets: FollowUpBuckets = { overdue: [], today: [], upcoming: [] };
  const sorted = [...rows].sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
  for (const row of sorted) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const late = daysLate(row.dueAt, now);
    if (late > 0) buckets.overdue.push(row);
    else if (late === 0) buckets.today.push(row);
    else buckets.upcoming.push(row);
  }
  return buckets;
}

export function dueLabel(dueAt: string, now: Date): string {
  const late = daysLate(dueAt, now);
  if (late === 0) return 'Today';
  if (late === 1) return '1 day late';
  if (late > 1) return `${late} days late`;
  if (late === -1) return 'Tomorrow';
  const due = new Date(dueAt);
  return due.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

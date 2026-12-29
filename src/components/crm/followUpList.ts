import type { CrmContactDetail, CrmDueFollowUp } from '@/services/app-api/crm';

/**
 * Signal Path CRM: the Follow-ups page, built from what the app already serves.
 * "Due" comes from GET /crm/follow-ups/due (open and due now or earlier).
 * "Coming up" comes from the open follow-ups on contact details. Marking one done is in useFollowUpDone.ts.
 */
export const CRM_FOLLOW_UPS_PATH = '/crm/follow-ups';

export interface FollowUpRow {
  id: string;
  contactId: string;
  name?: string | null;
  /** Null when we only have a phone number. */
  email: string | null;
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
  return rows.map((row) => ({ id: row.id, contactId: row.contactId, name: row.contactName ?? null, email: row.contactEmail, dueAt: row.dueAt, note: row.note }));
}

/** Open follow-ups from contact details that are not due yet, within the window. */
export function upcomingFromDetails(details: CrmContactDetail[], now: Date, windowDays = 14): FollowUpRow[] {
  const end = startOfDay(now) + (windowDays + 1) * DAY_MS;
  const rows: FollowUpRow[] = [];
  for (const detail of details) {
    for (const followUp of detail.followUps) {
      const due = new Date(followUp.dueAt).getTime();
      if (followUp.status !== 'open' || Number.isNaN(due) || due <= now.getTime() || due >= end) continue;
      rows.push({ id: followUp.id, contactId: detail.contact.id, name: detail.contact.name, email: detail.contact.email, dueAt: followUp.dueAt, note: followUp.note });
    }
  }
  return rows;
}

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

/** Signal Path CRM: the calendar (#63). Follow-ups are stored today; pickups and deals join once they have tables. */
import type { CrmDeal, CrmPickup } from '@/services/app-api/crm';
import { displayName } from './contactDirectory';
import { dealPath } from './deals';
import type { FollowUpRow } from './followUpList';
import { CRM_PICKUPS_PATH, todayIso } from './pickups';
import { CLOSED_STAGES } from './pipeline';

export const CRM_CALENDAR_PATH = '/crm/calendar';

/** How far ahead follow-ups are read. */
export const CALENDAR_DAYS_AHEAD = 60;

export type CalendarKind = 'follow-up' | 'pickup' | 'deal';

export const KIND_LABELS: Record<CalendarKind, string> = { 'follow-up': 'Follow-ups', pickup: 'Pickups', deal: 'Expected deals' };

export interface CalendarEvent {
  id: string;
  kind: CalendarKind;
  /** YYYY-MM-DD in the viewer's own time zone. */
  day: string;
  time: string | null;
  title: string;
  detail: string | null;
  to: string;
}

export function buildEvents({ followUps, names, pickups, deals }: {
  followUps: FollowUpRow[]; names: ReadonlyMap<string, string | null>; pickups: CrmPickup[]; deals: CrmDeal[];
}): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const seen = new Set<string>();
  for (const row of followUps) {
    const due = new Date(row.dueAt);
    if (seen.has(row.id) || Number.isNaN(due.getTime())) continue;
    seen.add(row.id);
    events.push({
      id: `follow-up-${row.id}`, kind: 'follow-up', day: todayIso(due), time: due.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
      title: names.get(row.contactId) ?? displayName(row), detail: row.note, to: `/crm/contacts/${encodeURIComponent(row.contactId)}`,
    });
  }
  for (const pickup of pickups) {
    if (!pickup.day || pickup.status !== 'scheduled') continue;
    events.push({ id: `pickup-${pickup.id}`, kind: 'pickup', day: pickup.day, time: pickup.window, title: pickup.contactName ?? pickup.items, detail: pickup.items, to: CRM_PICKUPS_PATH });
  }
  for (const deal of deals) {
    if (!deal.expectedOn || CLOSED_STAGES.has(deal.stage)) continue;
    events.push({ id: `deal-${deal.id}`, kind: 'deal', day: deal.expectedOn, time: null, title: deal.title, detail: deal.contactName ?? deal.contactEmail, to: dealPath(deal.id) });
  }
  return events.sort((a, b) => a.day.localeCompare(b.day) || a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title));
}

export interface CalendarMonth { year: number; /** 0 to 11 */ month: number }

export const monthOf = (date: Date): CalendarMonth => ({ year: date.getFullYear(), month: date.getMonth() });
export const addMonths = ({ year, month }: CalendarMonth, by: number): CalendarMonth => monthOf(new Date(year, month + by, 1));
export const monthLabel = ({ year, month }: CalendarMonth): string => new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
export const inMonth = (day: string, { year, month }: CalendarMonth): boolean => day.startsWith(`${year}-${String(month + 1).padStart(2, '0')}-`);

/** Whole weeks, Sunday first, that cover the month. */
export function monthDays({ year, month }: CalendarMonth): string[] {
  const start = 1 - new Date(year, month, 1).getDay();
  const weeks = Math.ceil((new Date(year, month + 1, 0).getDate() + 1 - start) / 7);
  return Array.from({ length: weeks * 7 }, (_, index) => todayIso(new Date(year, month, start + index)));
}

export function byDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const days = new Map<string, CalendarEvent[]>();
  for (const event of events) days.set(event.day, [...(days.get(event.day) ?? []), event]);
  return days;
}

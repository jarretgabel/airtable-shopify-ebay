import type { CrmPickup, CrmPickupInput, PickupStatus } from '@/services/app-api/crm';

export const CRM_PICKUPS_PATH = '/crm/pickups';

export const PICKUP_STATUS_LABELS: Record<PickupStatus, string> = {
  requested: 'Needs a day',
  scheduled: 'Scheduled',
  done: 'Picked up',
  cancelled: 'Cancelled',
};

export interface PickupDay {
  /** YYYY-MM-DD, or null for the "needs a day" group. */
  day: string | null;
  label: string;
  pickups: CrmPickup[];
}

function isoDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** "Today", "Tomorrow", or e.g. "Fri, Dec 18", in the computer's own time zone. */
export function dayLabel(day: string, now: Date): string {
  const today = isoDay(now);
  const tomorrow = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  if (day === today) return 'Today';
  if (day === tomorrow) return 'Tomorrow';
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * The pickup schedule: requests that still need a day first, then each upcoming day in order.
 * Scheduled pickups from past days that were never marked done show under "Overdue" so they aren't lost.
 */
export function pickupSchedule(pickups: CrmPickup[], now: Date): PickupDay[] {
  const today = isoDay(now);
  const live = pickups.filter((pickup) => pickup.status === 'requested' || pickup.status === 'scheduled');
  const needsDay = live.filter((pickup) => !pickup.day || pickup.status === 'requested').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const dated = live.filter((pickup) => pickup.day && pickup.status === 'scheduled');
  const overdue = dated.filter((pickup) => pickup.day! < today);
  const byDay = new Map<string, CrmPickup[]>();
  for (const pickup of dated.filter((row) => row.day! >= today)) byDay.set(pickup.day!, [...(byDay.get(pickup.day!) ?? []), pickup]);
  const groups: PickupDay[] = [];
  if (needsDay.length) groups.push({ day: null, label: 'Needs a day', pickups: needsDay });
  if (overdue.length) groups.push({ day: 'overdue', label: 'Overdue: not marked done', pickups: overdue.sort((a, b) => a.day!.localeCompare(b.day!)) });
  for (const day of [...byDay.keys()].sort()) {
    groups.push({ day, label: dayLabel(day, now), pickups: byDay.get(day)!.sort((a, b) => (a.window ?? '').localeCompare(b.window ?? '')) });
  }
  return groups;
}

export function pickupsOn(pickups: CrmPickup[], day: string): CrmPickup[] {
  return pickups.filter((pickup) => pickup.status === 'scheduled' && pickup.day === day);
}

export function todayIso(now: Date): string {
  return isoDay(now);
}

/** Opens the address in Google Maps directions. Address only; no name or phone goes in the link. */
export function mapsHref(address: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address.trim())}`;
}

/** A day's route as one Google Maps link with every stop, in the order listed (Maps allows up to 9 stops in between). */
export function routeHref(pickups: CrmPickup[]): string | null {
  const stops = pickups.map((pickup) => pickup.address.trim()).filter(Boolean);
  if (stops.length < 2) return null;
  const destination = stops[stops.length - 1];
  const waypoints = stops.slice(0, -1).slice(0, 9);
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&waypoints=${encodeURIComponent(waypoints.join('|'))}`;
}

export interface PickupDraft {
  contactId: string | null;
  contactLabel: string;
  phone: string;
  address: string;
  day: string;
  window: string;
  items: string;
  crew: string;
  notes: string;
}

export function emptyPickup(): PickupDraft {
  return { contactId: null, contactLabel: '', phone: '', address: '', day: '', window: '', items: '', crew: '', notes: '' };
}

export function draftFromPickup(pickup: CrmPickup): PickupDraft {
  return {
    contactId: pickup.contactId, contactLabel: pickup.contactName ?? '', phone: pickup.phone ?? '', address: pickup.address, day: pickup.day ?? '',
    window: pickup.window ?? '', items: pickup.items, crew: pickup.crew ?? '', notes: pickup.notes ?? '',
  };
}

export function pickupInput(draft: PickupDraft): CrmPickupInput {
  const optional = (value: string) => value.trim() || null;
  return {
    contactId: draft.contactId, personName: draft.contactId ? null : draft.contactLabel.trim(), phone: optional(draft.phone), address: draft.address.trim(),
    day: draft.day || null, window: optional(draft.window), items: draft.items.trim(), crew: optional(draft.crew), notes: optional(draft.notes),
  };
}

/** Done and cancelled ones, most recent day first. */
export function finishedPickups(pickups: CrmPickup[]): CrmPickup[] {
  return pickups.filter((pickup) => pickup.status === 'done' || pickup.status === 'cancelled')
    .sort((a, b) => (b.day ?? b.createdAt).localeCompare(a.day ?? a.createdAt));
}

/** `savedDay` is the day an existing pickup already has: an overdue one can still be corrected without moving it. */
export function validatePickup(draft: PickupDraft, now: Date, savedDay: string | null = null): Partial<Record<'contact' | 'address' | 'items' | 'day', string>> {
  const errors: Partial<Record<'contact' | 'address' | 'items' | 'day', string>> = {};
  if (!draft.contactId && !draft.contactLabel.trim()) errors.contact = 'Who are we picking up from?';
  if (!draft.address.trim()) errors.address = 'Add the address.';
  if (!draft.items.trim()) errors.items = 'What are we picking up?';
  if (draft.day && draft.day !== savedDay && draft.day < isoDay(now)) errors.day = 'That day has passed.';
  return errors;
}

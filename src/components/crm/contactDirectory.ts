import type { BuyerRow, CrmContactDetail, CrmContactRow } from '@/services/app-api/crm';

/**
 * Signal Path CRM, step 1: one directory built from what the app already serves.
 * Sellers are `contacts` rows; buyers come from the sales summary and are matched to a contact by email.
 * Types are what staff picked plus what the history shows.
 */
export type ContactType = 'seller' | 'buyer' | 'vendor' | 'contact';

export interface DirectoryEntry {
  key: string;
  contactId: string | null;
  name: string | null;
  email: string | null;
  location: string | null;
  types: ContactType[];
  soldCount: number;
  boughtCount: number;
  spent: number;
  lastPurchase: string | null;
  openFollowUps: number;
  buyer: BuyerRow | null;
}

const emailKey = (email: string | null | undefined): string => (email ?? '').trim().toLowerCase();

export function buildDirectory(contacts: CrmContactRow[], buyers: BuyerRow[]): DirectoryEntry[] {
  const buyersByEmail = new Map<string, BuyerRow>();
  for (const buyer of buyers) {
    const key = emailKey(buyer.email);
    if (key) buyersByEmail.set(key, buyer);
  }
  const used = new Set<BuyerRow>();
  const entries: DirectoryEntry[] = contacts.map((contact) => {
    const buyer = buyersByEmail.get(emailKey(contact.email)) ?? null;
    if (buyer) used.add(buyer);
    const picked = contact.types ?? [];
    const types: ContactType[] = [];
    if (contact.itemCount > 0 || picked.includes('seller')) types.push('seller');
    if (buyer || picked.includes('buyer')) types.push('buyer');
    if (picked.includes('vendor')) types.push('vendor');
    if (types.length === 0) types.push('contact');
    return {
      key: `c:${contact.id}`,
      contactId: contact.id,
      name: contact.name,
      email: contact.email,
      location: contact.location,
      types,
      soldCount: contact.itemCount,
      boughtCount: buyer?.itemCount ?? 0,
      spent: buyer?.totalSpent ?? 0,
      lastPurchase: buyer?.lastPurchase ?? null,
      openFollowUps: contact.openFollowUps,
      buyer,
    };
  });
  for (const buyer of buyers) {
    if (used.has(buyer)) continue;
    entries.push({
      key: `b:${buyer.key}`,
      contactId: null,
      name: buyer.name,
      email: buyer.email,
      location: buyer.shipTo,
      types: ['buyer'],
      soldCount: 0,
      boughtCount: buyer.itemCount,
      spent: buyer.totalSpent,
      lastPurchase: buyer.lastPurchase,
      openFollowUps: 0,
      buyer,
    });
  }
  return entries;
}

export type DirectoryFilter = 'all' | 'seller' | 'buyer' | 'follow-ups';

export function filterDirectory(entries: DirectoryEntry[], filter: DirectoryFilter): DirectoryEntry[] {
  if (filter === 'all') return entries;
  if (filter === 'follow-ups') return entries.filter((entry) => entry.openFollowUps > 0);
  return entries.filter((entry) => entry.types.includes(filter));
}

export function displayName(entry: { name?: string | null; email: string | null }): string {
  return entry.name?.trim() || entry.email?.trim() || 'Unknown contact';
}

export function initials(entry: Pick<DirectoryEntry, 'name' | 'email'>): string {
  const source = displayName(entry).replace(/@.*/, '');
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : source.slice(0, 2);
  return letters.toUpperCase();
}

export interface TimelineEvent {
  id: string;
  at: string;
  kind: 'purchase' | 'interaction' | 'follow-up';
  title: string;
  detail: string | null;
}

const INTERACTION_LABELS: Record<string, string> = {
  email: 'Email', call: 'Call', text: 'Text', visit: 'Visit', note: 'Note', other: 'Activity',
};

/** Dated events, newest first. Items sold to us carry no date in the API yet, so they are listed separately. */
export function buildTimeline(detail: CrmContactDetail | null, buyer: BuyerRow | null): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  for (const interaction of detail?.interactions ?? []) {
    events.push({
      id: `i:${interaction.id}`,
      at: interaction.occurredAt,
      kind: 'interaction',
      title: INTERACTION_LABELS[interaction.kind] ?? 'Activity',
      detail: [interaction.summary, interaction.createdBy ? `by ${interaction.createdBy}` : null].filter(Boolean).join(' · ') || null,
    });
  }
  for (const followUp of detail?.followUps ?? []) {
    events.push({
      id: `f:${followUp.id}`,
      at: followUp.dueAt,
      kind: 'follow-up',
      title: followUp.status === 'open' ? 'Follow-up due' : `Follow-up ${followUp.status}`,
      detail: followUp.note,
    });
  }
  for (const [index, item] of (buyer?.items ?? []).entries()) {
    if (!item.soldAt) continue;
    events.push({
      id: `p:${item.recordId}:${index}`,
      at: item.soldAt,
      kind: 'purchase',
      title: `Bought ${item.title || item.sku || 'an item'}`,
      detail: [item.price != null ? formatMoney(item.price) : null, item.soldVia, item.order].filter(Boolean).join(' · ') || null,
    });
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** "Harmon Kardon" + "Harmon Kardon Avr 8000" reads as one name, not the make twice. */
export function itemLabel(make: string | null, model: string | null): string {
  const m = (make ?? '').trim();
  const mo = (model ?? '').trim();
  if (m && mo.toLowerCase().startsWith(m.toLowerCase())) return mo;
  const firstWord = m.split(/\s+/)[0]?.toLowerCase();
  if (m && firstWord && mo.toLowerCase().startsWith(`${firstWord} `)) return `${m} ${mo.slice(firstWord.length + 1)}`.trim();
  return [m, mo].filter(Boolean).join(' ');
}

export function formatMoney(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: value % 1 === 0 ? 0 : 2 });
}

export function formatDay(value: string | null): string {
  if (!value) return '—';
  // A plain YYYY-MM-DD means that day here; on its own it would parse as midnight UTC, the day before in the US.
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00` : value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

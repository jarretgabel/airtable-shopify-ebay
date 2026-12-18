/**
 * Signal Path CRM: customer value tags, worked out from the buying and selling history the app already has.
 * Nothing is stored: the tags are recalculated every time. The thresholds are a starting point for Adam to set.
 */
import type { DirectoryEntry } from './contactDirectory';

export type CustomerTag = 'vip' | 'repeat' | 'new' | 'lapsed' | 'repeat-seller';

export const TAG_RULES = {
  /** Lifetime spend, in dollars, that makes a buyer a VIP. */
  vipSpend: 5000,
  /** Days since the last purchase before a buyer counts as lapsed. */
  lapsedDays: 180,
  /** A first purchase within this many days makes a new customer. */
  newDays: 30,
} as const;

export const TAG_LABELS: Record<CustomerTag, string> = {
  vip: 'VIP',
  repeat: 'Repeat buyer',
  new: 'New customer',
  lapsed: 'Lapsed',
  'repeat-seller': 'Repeat seller',
};

export const TAG_HINTS: Record<CustomerTag, string> = {
  vip: `Spent $${TAG_RULES.vipSpend.toLocaleString('en-US')} or more`,
  repeat: 'Bought on 2 or more separate orders',
  new: `First purchase in the last ${TAG_RULES.newDays} days`,
  lapsed: `No purchase in ${TAG_RULES.lapsedDays}+ days`,
  'repeat-seller': 'Sold us 2 or more items',
};

export const CUSTOMER_TAGS: CustomerTag[] = ['vip', 'repeat', 'new', 'lapsed', 'repeat-seller'];

const DAY_MS = 86_400_000;

/** Separate orders: by order number, else by the day it sold, else one per item. */
export function orderCount(entry: Pick<DirectoryEntry, 'buyer'>): number {
  const items = entry.buyer?.items ?? [];
  if (items.length === 0) return 0;
  const keys = new Set(items.map((item) => item.order?.trim() || (item.soldAt ? item.soldAt.slice(0, 10) : `item:${item.recordId}`)));
  return keys.size;
}

function firstPurchase(entry: Pick<DirectoryEntry, 'buyer'>): number | null {
  const times = (entry.buyer?.items ?? []).map((item) => (item.soldAt ? new Date(item.soldAt).getTime() : Number.NaN)).filter((time) => !Number.isNaN(time));
  return times.length ? Math.min(...times) : null;
}

export function customerTags(entry: Pick<DirectoryEntry, 'buyer' | 'spent' | 'lastPurchase' | 'soldCount' | 'boughtCount'>, now: Date): CustomerTag[] {
  const tags: CustomerTag[] = [];
  const orders = orderCount(entry);
  if (entry.boughtCount > 0) {
    if (entry.spent >= TAG_RULES.vipSpend) tags.push('vip');
    if (orders >= 2) tags.push('repeat');
    const first = firstPurchase(entry);
    if (orders <= 1 && first !== null && now.getTime() - first <= TAG_RULES.newDays * DAY_MS) tags.push('new');
    const last = entry.lastPurchase ? new Date(entry.lastPurchase).getTime() : Number.NaN;
    if (!Number.isNaN(last) && now.getTime() - last > TAG_RULES.lapsedDays * DAY_MS) tags.push('lapsed');
  }
  if (entry.soldCount >= 2) tags.push('repeat-seller');
  return tags;
}

export function countTags(entries: DirectoryEntry[], now: Date): Record<CustomerTag, number> {
  const counts = Object.fromEntries(CUSTOMER_TAGS.map((tag) => [tag, 0])) as Record<CustomerTag, number>;
  for (const entry of entries) for (const tag of customerTags(entry, now)) counts[tag] += 1;
  return counts;
}

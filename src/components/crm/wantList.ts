import type { CrmWant, WantStatus } from '@/services/app-api/crm';
import { parseDollars } from './pipeline';

export const CRM_WANTS_PATH = '/crm/wants';

export const WANT_STATUS_LABELS: Record<WantStatus, string> = {
  open: 'Waiting',
  told: 'Told them',
  closed: 'Closed',
};

/** A piece of stock to check wants against: a Shopify product, in plain fields. */
export interface StockItem {
  id: string;
  title: string;
  vendor: string | null;
  url: string | null;
  priceCents: number | null;
}

function tokens(text: string): string[] {
  return text.toLowerCase().replace(/&/g, ' and ').split(/[^a-z0-9]+/).filter(Boolean);
}

/** Joined so "MC 275", "MC-275" and "MC275" all read as "mc275". */
function squash(text: string): string {
  return tokens(text).join('');
}

/**
 * Does this stock item fit the want? The brand must appear in the title or vendor, and every word of the model
 * must appear in the title (spaces and dashes ignored, so "MC-275" fits "MC275"). A want with no model matches
 * any item of the brand, narrowed by the category words when there are any.
 */
export function stockFits(want: Pick<CrmWant, 'brand' | 'model' | 'category'>, item: StockItem): boolean {
  const brand = squash(want.brand);
  if (!brand) return false;
  const haystack = squash(`${item.vendor ?? ''} ${item.title}`);
  if (!haystack.includes(brand)) return false;
  const title = squash(item.title);
  const titleWords = new Set(tokens(item.title));
  if (want.model?.trim()) return title.includes(squash(want.model));
  const categoryWords = tokens(want.category ?? '').filter((word) => word.length > 2);
  return categoryWords.length === 0 || categoryWords.some((word) => titleWords.has(word) || titleWords.has(`${word}s`) || titleWords.has(word.replace(/s$/, '')));
}

export interface WantMatch {
  want: CrmWant;
  items: StockItem[];
  /** Matches priced at or under the customer's limit; all of them when there is no limit or no price. */
  inBudget: StockItem[];
}

/** Open wants with the stock that fits each one, wants with matches first. */
export function matchWants(wants: CrmWant[], stock: StockItem[]): WantMatch[] {
  return wants
    .filter((want) => want.status === 'open')
    .map((want) => {
      const items = stock.filter((item) => stockFits(want, item));
      const inBudget = want.maxPriceCents === null ? items : items.filter((item) => item.priceCents === null || item.priceCents <= want.maxPriceCents!);
      return { want, items, inBudget };
    })
    .sort((a, b) => b.items.length - a.items.length || a.want.createdAt.localeCompare(b.want.createdAt));
}

export function wantLabel(want: Pick<CrmWant, 'brand' | 'model' | 'category'>): string {
  return [want.brand, want.model, want.model ? null : want.category].filter((part) => part && part.trim()).join(' ');
}

export function filterWants(wants: CrmWant[], status: WantStatus | 'all', search: string): CrmWant[] {
  const term = search.trim().toLowerCase();
  return wants.filter((want) => (status === 'all' || want.status === status)
    && (!term || `${wantLabel(want)} ${want.contactName ?? ''} ${want.contactEmail ?? ''} ${want.notes ?? ''}`.toLowerCase().includes(term)));
}

/** Plain email draft telling a customer their piece came in. No price or hold promise: a person adds those. */
export function wantEmail(want: CrmWant, item: StockItem, senderName: string): { subject: string; body: string } {
  const first = want.contactName?.trim().split(/\s+/)[0] ?? '';
  const lines = [
    `Hi${first ? ` ${first}` : ''},`,
    '',
    `You asked us to let you know when ${/^[aeiou]/i.test(wantLabel(want)) ? 'an' : 'a'} ${wantLabel(want)} came in. We just got one: ${item.title}.`,
    item.url ? `You can see it here: ${item.url}` : null,
    '',
    'Reply to this email or give us a call if you would like to hear it or hold it.',
    '',
    senderName ? `${senderName}\nResolution AV` : 'Resolution AV',
  ].filter((line) => line !== null);
  return { subject: `It came in: ${item.title}`, body: lines.join('\n') };
}

export interface WantDraft {
  contactId: string | null;
  contactLabel: string;
  brand: string;
  model: string;
  category: string;
  maxPrice: string;
  notes: string;
}

export function emptyWant(): WantDraft {
  return { contactId: null, contactLabel: '', brand: '', model: '', category: '', maxPrice: '', notes: '' };
}

export function validateWant(draft: WantDraft): Partial<Record<'contact' | 'brand' | 'maxPrice', string>> {
  const errors: Partial<Record<'contact' | 'brand' | 'maxPrice', string>> = {};
  if (!draft.contactId && !draft.contactLabel.trim()) errors.contact = 'Who wants it?';
  if (!draft.brand.trim()) errors.brand = 'Add the brand.';
  if (Number.isNaN(parseDollars(draft.maxPrice))) errors.maxPrice = 'Use a dollar amount, like 4,500.';
  return errors;
}

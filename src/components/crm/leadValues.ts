import type { CrmLeadValue } from '@/services/app-api/crm';
import type { CrmLead } from './leads';

export type LeadValues = ReadonlyMap<string, CrmLeadValue>;
export type LeadSort = 'default' | 'value';

export const LEAD_SORTS: Array<{ value: LeadSort; label: string }> = [{ value: 'default', label: 'By date' }, { value: 'value', label: 'Highest value' }];

/** Two figures are as exact as these estimates get: 1,234 reads as $1,200. */
export function roughPrice(amount: number): string {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, amount))) - 1);
  return `$${(Math.round(amount / step) * step).toLocaleString('en-US')}`;
}

export function priceRange(low: number, high: number): string {
  const [from, to] = [roughPrice(low), roughPrice(high)];
  return from === to ? from : `${from}–${to.slice(1)}`;
}

/** The team's own figure when there is one, otherwise the estimated range. Null when there is neither. */
export function valueLabel(value: CrmLeadValue | undefined): string | null {
  if (value?.feedback?.value) return `$${value.feedback.value.toLocaleString('en-US')}`;
  return value && value.low !== null && value.high !== null ? priceRange(value.low, value.high) : null;
}

const amountOf = (value: CrmLeadValue | undefined): number => value?.feedback?.value ?? value?.likely ?? -1;

/** Highest first. Leads without an estimate stay on the list, at the end and in their usual order. */
export function byValue(leads: CrmLead[], values: LeadValues): CrmLead[] {
  return [...leads].sort((a, b) => amountOf(values.get(b.id)) - amountOf(values.get(a.id)));
}

/** "1,500" or "$1500" as a whole number of dollars; null when it isn't one. */
export function parsePrice(text: string): number | null {
  const plain = text.replace(/[$,\s]/g, '');
  const amount = /^\d+$/.test(plain) ? Number(plain) : 0;
  return amount >= 1 && amount <= 1_000_000 ? amount : null;
}

/** Signal Path CRM: where each lead has got to (#61). Statuses match Ed's Zendesk; there is no table yet, so nothing saves. */
import type { CrmLeadState, LeadStatus } from '@/services/app-api/crm';
import type { CrmLead } from './leads';

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: 'New',
  working: 'Working',
  'follow-up-1': 'Follow-up 1',
  'follow-up-2': 'Follow-up 2',
  unqualified: 'Unqualified',
  converted: 'Made a deal',
};

/** The ones a person picks. "Made a deal" is set by making the deal. */
export const PICKABLE_STATUSES: LeadStatus[] = ['new', 'working', 'follow-up-1', 'follow-up-2', 'unqualified'];

/** From Zendesk's list, reworded; Ed still has to say which ones to keep. */
export const LEAD_REASONS = [
  'Not hi-fi', 'Low value: under $250', 'Low value: $250 to $500', 'Low value: $500 to $1,000', 'Too niche', 'Damaged or poor condition',
  'Too far away', 'Already sold', 'General email, not a lead', 'Spam', 'Other',
];

/** Statuses by lead id, or null until the app has a leads table. */
export type LeadStates = ReadonlyMap<string, CrmLeadState>;

/** A rejected quote request is unqualified whatever was saved here; with nothing saved, a lead is new. */
export function leadStatus(lead: CrmLead, states: LeadStates | null): LeadStatus {
  if (!lead.open) return 'unqualified';
  return states?.get(lead.id)?.status ?? 'new';
}

export type LeadStatusFilter = LeadStatus | 'all';

export function withStatus(leads: CrmLead[], filter: LeadStatusFilter, states: LeadStates | null): CrmLead[] {
  return filter === 'all' ? leads : leads.filter((lead) => leadStatus(lead, states) === filter);
}

/** Filter chips for the statuses these leads are in, with "All" first. */
export function statusOptions(leads: CrmLead[], states: LeadStates | null): Array<{ value: LeadStatusFilter; label: string; count: number }> {
  const counts = new Map<LeadStatus, number>();
  for (const lead of leads) counts.set(leadStatus(lead, states), (counts.get(leadStatus(lead, states)) ?? 0) + 1);
  const used = (Object.keys(LEAD_STATUS_LABELS) as LeadStatus[]).filter((status) => counts.has(status));
  return [{ value: 'all', label: 'All', count: leads.length }, ...used.map((status) => ({ value: status, label: LEAD_STATUS_LABELS[status], count: counts.get(status) ?? 0 }))];
}

export interface LeadStatusDraft { status: LeadStatus; reason: string }

export function validateLeadStatus(draft: LeadStatusDraft): { reason?: string } {
  return draft.status === 'unqualified' && !draft.reason ? { reason: 'Say why it is unqualified.' } : {};
}

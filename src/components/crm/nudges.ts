/** Signal Path CRM: the leads and deals My day points out because nobody has been in touch for two weeks (#70). */
import type { CrmEmailThread } from '@/services/app-api/crm';
import { dealPath, dealsInView, isDealDue } from './deals';
import { gearSummary, leadName, leadPath, leadsInView, type CrmLead } from './leads';
import type { LeadStates } from './leadStatus';
import { DEAL_TRACKS, STAGE_LABELS } from './pipeline';
import type { DealsData } from './useDeals';
import { buildThreadLookup, daysQuiet, lastDealContact, lastLeadContact, needsNudge } from './waiting';

export interface QuietLeads { leads: CrmLead[]; states: LeadStates; threads: CrmEmailThread[]; mailbox: boolean }
export interface Nudge { path: string; title: string; sub: string; owner: string | null; days: number }

/** The longest quiet first. A deal already due for a follow-up is left out, because My day lists it under Deals to follow up. */
export function buildNudges({ leads, states, threads }: QuietLeads, deals: Pick<DealsData, 'deals' | 'days'> | null, now: Date): Nudge[] {
  const threadsFor = buildThreadLookup(threads);
  const quietLeads = leadsInView(leads, 'cold', [], now, { states, threadsFor }).flatMap((lead): Nudge[] => {
    const last = lastLeadContact(lead, states, threadsFor({ leadId: lead.id, email: lead.email }));
    return needsNudge(last, now) ? [{ path: leadPath(lead.id), title: leadName(lead), sub: `Lead · ${gearSummary(lead)}`, owner: states.get(lead.id)?.owner ?? null, days: daysQuiet(last, now) }] : [];
  });
  const quietDeals = deals ? DEAL_TRACKS.flatMap((track) => dealsInView(deals.deals, track, 'cold', now, deals.days, threadsFor)).flatMap((deal): Nudge[] => {
    const last = lastDealContact(deal, threadsFor({ dealId: deal.id, contactId: deal.contactId, email: deal.contactEmail }));
    return needsNudge(last, now) && !isDealDue(deal, now, deals.days) ? [{ path: dealPath(deal.id), title: deal.title, sub: `Deal · ${STAGE_LABELS[deal.stage]}`, owner: deal.owner, days: daysQuiet(last, now) }] : [];
  }) : [];
  return [...quietLeads, ...quietDeals].sort((a, b) => b.days - a.days);
}

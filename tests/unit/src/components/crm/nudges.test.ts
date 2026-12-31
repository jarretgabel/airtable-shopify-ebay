import { describe, expect, it } from 'vitest';
import type { CrmLead } from '@/components/crm/leads';
import { buildNudges, type QuietLeads } from '@/components/crm/nudges';
import type { CrmDeal } from '@/components/crm/pipeline';
import type { CrmEmailThread, CrmLeadState } from '@/services/app-api/crm';

const NOW = new Date('2026-12-26T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const lead = (id: string, days: number, extra: Partial<CrmLead> = {}): CrmLead => ({
  id, open: true, sellerName: id, email: `${id}@example.com`, phone: null, location: null, zip: null, source: null, heard: null, note: null, submittedAt: daysAgo(days), gear: [], ...extra,
});
const deal = (id: string, days: number, extra: Partial<CrmDeal> = {}): CrmDeal => ({
  id, track: 'buy', stage: 'follow-up-2', title: id, contactId: null, contactName: null, contactEmail: null, valueCents: null, owner: 'ed@example.com', nextStep: null,
  expectedOn: null, inquiryId: null, source: null, closeReason: null, itemRecordIds: [], notes: null, stageChangedAt: daysAgo(days), createdAt: daysAgo(90), ...extra,
});
const state = (key: string, extra: Partial<CrmLeadState> = {}): [string, CrmLeadState] => [key, { id: key, submissionKey: key, status: 'working', reason: null, owner: null, statusChangedAt: daysAgo(40), ...extra }];
const quiet = (leads: CrmLead[], extra: Partial<QuietLeads> = {}): QuietLeads => ({ leads, states: new Map(), threads: [], mailbox: false, ...extra });
const titles = (...args: Parameters<typeof buildNudges>) => buildNudges(...args).map((nudge) => nudge.title);

describe('the 14-day nudge', () => {
  it('starts on day 14 and stops after a week', () => {
    expect(titles(quiet([lead('d13', 13.9), lead('d14', 14), lead('d20', 20.9), lead('d21', 21)]), null, NOW)).toEqual(['d20', 'd14']);
  });

  it('counts from the last contact, and carries the owner', () => {
    const states = new Map([state('called', { lastContactAt: daysAgo(2) }), state('quiet', { lastContactAt: daysAgo(15), owner: 'ana@example.com' })]);
    const threads = [{ id: 't', personEmail: 'emailed@example.com', lastMessageAt: daysAgo(1), lastDirection: 'out' } as CrmEmailThread];
    expect(buildNudges(quiet([lead('called', 60), lead('quiet', 60), lead('emailed', 15)], { states, threads }), null, NOW)).toEqual([
      { path: '/crm/leads/quiet', title: 'quiet', sub: 'Lead · No gear listed', owner: 'ana@example.com', days: 15 },
    ]);
  });

  it('leaves out closed leads and leads that became a deal', () => {
    expect(titles(quiet([lead('closed', 15, { open: false }), lead('made', 15, { dealId: 'd1' })]), null, NOW)).toEqual([]);
  });

  it('adds deals of both kinds, but not one already due, closed or waiting for its pickup day', () => {
    const deals = [
      deal('buying', 15), deal('selling', 16, { track: 'sell', stage: 'quoted' }), deal('due', 15, { stage: 'quote-sent' }),
      deal('lost', 15, { stage: 'lost' }), deal('booked', 15, { stage: 'scheduled', expectedOn: '2027-01-15' }),
    ];
    expect(titles(quiet([lead('a', 14)]), { deals, days: { 'follow-up-2': 16, quoted: 30, 'quote-sent': 7 } }, NOW)).toEqual(['selling', 'buying', 'a']);
  });
});

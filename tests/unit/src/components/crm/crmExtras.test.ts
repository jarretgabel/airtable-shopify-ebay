import { describe, expect, it } from 'vitest';
import { CRM_SUB_PATHS, isCrmPath } from '@/app/sectionPaths';
import { CRM_DUPLICATES_PATH } from '@/components/crm/duplicates';
import { CRM_FOLLOW_UPS_PATH } from '@/components/crm/followUpList';
import { CRM_INBOX_PATH } from '@/components/crm/inbox';
import { CRM_MY_DAY_PATH } from '@/components/crm/MyDayPage';
import { CRM_PICKUPS_PATH, dayLabel, emptyPickup, mapsHref, pickupSchedule, routeHref, validatePickup } from '@/components/crm/pickups';
import { CRM_DEALS_PATH, CRM_PIPELINE_PATH } from '@/components/crm/deals';
import { CRM_REVIEWS_PATH } from '@/components/crm/reviewRequests';
import { CRM_REPLIES_PATH } from '@/components/crm/savedReplies';
import {
  CRM_TRADE_INS_PATH, emptyTradeIn, filterTradeIns, summarizeTradeIns, tradeInRows, validateTradeIn, draftFromTradeIn,
} from '@/components/crm/tradeIns';
import { CRM_VENDORS_PATH } from '@/components/crm/vendors';
import { CRM_WANTS_PATH, emptyWant, filterWants, matchWants, stockFits, validateWant, wantEmail, wantLabel, type StockItem } from '@/components/crm/wantList';
import type { CrmPickup, CrmTradeIn, CrmWant } from '@/services/app-api/crm';

const want = (id: string, brand: string, model: string | null, extra: Partial<CrmWant> = {}): CrmWant => ({
  id, contactId: null, contactName: 'Pat Lee', contactEmail: 'pat@example.com', contactPhone: null, brand, model, category: null,
  maxPriceCents: null, notes: null, status: 'open', createdAt: `2026-12-0${id}T10:00:00Z`, updatedAt: null, ...extra,
});
const item = (id: string, title: string, priceCents: number | null = null, vendor: string | null = null): StockItem => ({ id, title, vendor, url: `https://resolutionavnyc.com/products/${id}`, priceCents });

describe('want list', () => {
  const stock = [
    item('1', 'McIntosh MC-275 Tube Power Amplifier', 600000, 'McIntosh'),
    item('2', 'McIntosh C2700 Preamplifier', 800000, 'McIntosh'),
    item('3', 'Leben CS-600X Integrated Amplifier', 500000, 'Leben'),
    item('4', 'Marantz 2270 Receiver', 150000, null),
  ];

  it('matches brand plus model, ignoring spaces and dashes', () => {
    expect(stockFits({ brand: 'McIntosh', model: 'MC275', category: null }, stock[0])).toBe(true);
    expect(stockFits({ brand: 'mcintosh', model: 'mc 275', category: null }, stock[0])).toBe(true);
    expect(stockFits({ brand: 'McIntosh', model: 'MC275', category: null }, stock[1])).toBe(false);
    expect(stockFits({ brand: 'Marantz', model: '2270', category: null }, stock[3])).toBe(true);
  });

  it('with no model, matches the brand narrowed by kind', () => {
    expect(stock.filter((s) => stockFits({ brand: 'McIntosh', model: null, category: null }, s)).map((s) => s.id)).toEqual(['1', '2']);
    expect(stock.filter((s) => stockFits({ brand: 'McIntosh', model: null, category: 'amplifiers' }, s)).map((s) => s.id)).toEqual(['1']);
    expect(stockFits({ brand: '', model: null, category: null }, stock[0])).toBe(false);
  });

  it('puts wants with matches first and splits out what is in budget', () => {
    const result = matchWants([
      want('1', 'Krell', 'KSA-250'),
      want('2', 'McIntosh', null, { maxPriceCents: 700000 }),
      want('3', 'Leben', null, { status: 'told' }),
    ], stock);
    expect(result.map((m) => m.want.id)).toEqual(['2', '1']);
    expect(result[0].items).toHaveLength(2);
    expect(result[0].inBudget.map((s) => s.id)).toEqual(['1']);
  });

  it('labels, filters and drafts the tell-them email without a price', () => {
    expect(wantLabel(want('1', 'McIntosh', 'MC275'))).toBe('McIntosh MC275');
    expect(wantLabel(want('1', 'McIntosh', null, { category: 'amp' }))).toBe('McIntosh amp');
    expect(filterWants([want('1', 'McIntosh', 'MC275'), want('2', 'Leben', null, { status: 'closed' })], 'open', 'mac')).toHaveLength(0);
    expect(filterWants([want('1', 'McIntosh', 'MC275'), want('2', 'Leben', null, { status: 'closed' })], 'all', 'pat')).toHaveLength(2);
    const email = wantEmail(want('1', 'McIntosh', 'MC275'), stock[0], 'Jarret');
    expect(email.subject).toBe('It came in: McIntosh MC-275 Tube Power Amplifier');
    expect(email.body).toContain('Hi Pat,');
    expect(email.body).toContain('https://resolutionavnyc.com/products/1');
    expect(email.body).not.toMatch(/\$/);
    expect(email.body).toContain('when a McIntosh MC275 came in');
    expect(wantEmail(want('1', 'Accuphase', 'A-48S'), stock[0], '').body).toContain('when an Accuphase A-48S came in');
  });

  it('validates who, brand and budget', () => {
    expect(Object.keys(validateWant(emptyWant()))).toEqual(['contact', 'brand']);
    expect(validateWant({ ...emptyWant(), contactLabel: 'Pat', phone: '555', brand: 'Krell', maxPrice: 'lots' })).toEqual({ maxPrice: 'Use a dollar amount, like 4,500.' });
  });
});

describe('pickups', () => {
  const now = new Date(2026, 11, 16, 9, 0);
  const pickup = (id: string, status: CrmPickup['status'], day: string | null, extra: Partial<CrmPickup> = {}): CrmPickup => ({
    id, contactId: null, contactName: `Seller ${id}`, contactPhone: null, address: `${id} Main St, Brooklyn NY`, day, window: null,
    items: '2 speakers', crew: null, status, notes: null, createdAt: `2026-12-1${id}T10:00:00Z`, ...extra,
  });

  it('labels today, tomorrow and other days', () => {
    expect(dayLabel('2026-12-16', now)).toBe('Today');
    expect(dayLabel('2026-12-17', now)).toBe('Tomorrow');
    expect(dayLabel('2026-12-18', now)).toBe('Fri, Dec 18');
  });

  it('orders the schedule: needs a day, overdue, then each day by time', () => {
    const groups = pickupSchedule([
      pickup('1', 'scheduled', '2026-12-17', { window: '2pm' }),
      pickup('2', 'scheduled', '2026-12-16'),
      pickup('3', 'requested', null),
      pickup('4', 'scheduled', '2026-12-14'),
      pickup('5', 'done', '2026-12-16'),
      pickup('6', 'scheduled', '2026-12-17', { window: '10am' }),
    ], now);
    expect(groups.map((g) => g.label)).toEqual(['Needs a day', 'Overdue: not marked done', 'Today', 'Tomorrow']);
    expect(groups[3].pickups.map((p) => p.id)).toEqual(['6', '1']);
  });

  it('builds map links from the address only', () => {
    expect(mapsHref(' 1 Main St, Brooklyn ')).toBe('https://www.google.com/maps/dir/?api=1&destination=1%20Main%20St%2C%20Brooklyn');
    expect(routeHref([pickup('1', 'scheduled', 'x')])).toBeNull();
    const route = routeHref([pickup('1', 'scheduled', 'x'), pickup('2', 'scheduled', 'x')])!;
    expect(route).toContain('destination=2%20Main');
    expect(route).toContain('waypoints=1%20Main');
    expect(route).not.toContain('Seller');
  });

  it('validates the form and refuses a past day', () => {
    expect(Object.keys(validatePickup(emptyPickup(), now))).toEqual(['contact', 'address', 'items']);
    expect(validatePickup({ ...emptyPickup(), contactLabel: 'A', address: 'B', items: 'C', day: '2026-12-15' }, now)).toEqual({ day: 'That day has passed.' });
  });
});

describe('trade-ins', () => {
  const now = new Date('2026-12-16T12:00:00Z');
  const trade = (id: string, stage: CrmTradeIn['stage'], changed: string, extra: Partial<CrmTradeIn> = {}): CrmTradeIn => ({
    id, contactId: null, contactName: `Buyer ${id}`, contactEmail: null, tradingIn: `Amp ${id}`, toward: null, offerCents: null, stage,
    owner: null, notes: null, createdAt: '2026-12-01T00:00:00Z', stageChangedAt: changed, ...extra,
  });

  it('flags each stage after its own number of days', () => {
    const rows = tradeInRows([
      trade('1', 'requested', '2026-12-14T11:00:00Z'),
      trade('2', 'evaluating', '2026-12-14T11:00:00Z'),
      trade('3', 'offered', '2026-12-13T11:00:00Z', { offerCents: 180000 }),
      trade('4', 'accepted', '2026-11-01T00:00:00Z', { offerCents: 50000 }),
    ], now);
    expect(rows.map((row) => row.late)).toEqual([true, false, true, false]);
    expect(summarizeTradeIns(rows)).toEqual({ open: 3, late: 2, offeredCents: 180000, acceptedCents: 50000 });
  });

  it('filters and puts late open ones first', () => {
    const rows = tradeInRows([
      trade('1', 'evaluating', '2026-12-15T00:00:00Z'),
      trade('2', 'offered', '2026-12-10T00:00:00Z'),
      trade('3', 'declined', '2026-12-01T00:00:00Z'),
    ], now);
    expect(filterTradeIns(rows, 'open', '').map((row) => row.id)).toEqual(['2', '1']);
    expect(filterTradeIns(rows, 'late', '').map((row) => row.id)).toEqual(['2']);
    expect(filterTradeIns(rows, 'closed', '').map((row) => row.id)).toEqual(['3']);
    expect(filterTradeIns(rows, 'all', 'amp 3').map((row) => row.id)).toEqual(['3']);
  });

  it('needs an offer once one is made, and round-trips a row', () => {
    expect(Object.keys(validateTradeIn(emptyTradeIn()))).toEqual(['contact', 'tradingIn']);
    expect(validateTradeIn({ ...emptyTradeIn(), contactLabel: 'A', tradingIn: 'B', stage: 'offered' })).toEqual({ offer: 'Add the offer once one is made.' });
    expect(draftFromTradeIn(trade('1', 'offered', 'x', { offerCents: 125050 })).offer).toBe('1250.5');
  });
});

describe('CRM paths', () => {
  it('every CRM page path is known to the router and guard', () => {
    const pagePaths = [CRM_MY_DAY_PATH, CRM_DEALS_PATH, CRM_PIPELINE_PATH, CRM_INBOX_PATH, CRM_FOLLOW_UPS_PATH, CRM_REVIEWS_PATH, CRM_REPLIES_PATH, CRM_DUPLICATES_PATH, CRM_WANTS_PATH, CRM_PICKUPS_PATH, CRM_TRADE_INS_PATH, CRM_VENDORS_PATH];
    for (const path of pagePaths) {
      expect(CRM_SUB_PATHS).toContain(path);
      expect(isCrmPath(path)).toBe(true);
    }
  });
});

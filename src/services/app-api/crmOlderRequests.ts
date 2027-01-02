import { AppApiHttpError } from './errors';
import { getJson } from './http';

export interface OlderRequestFile { filename: string; isPhoto: boolean; url: string }
export interface OlderRequestGear { name: string; condition: string | null; notes: string | null; files: OlderRequestFile[] }
/** A quote request from before the app. File links stop working after an hour. */
export interface OlderRequest { id: string; sentAt: string | null; notes: string | null; gear: OlderRequestGear[] }

export interface OlderQuoteItem { name: string; amount: number | null }
/** A quote or receipt from before the app. */
export interface OlderQuote {
  id: string; number: string | null; createdAt: string | null; method: string | null; pickupAt: string | null; paidBy: string | null;
  items: OlderQuoteItem[]; total: number | null; files: OlderRequestFile[];
}
export interface OlderHistory { requests: OlderRequest[]; quotes: OlderQuote[] }

export async function getOlderRequests(contactId: string): Promise<OlderHistory> {
  try {
    const { requests = [], quotes = [] } = await getJson<Partial<OlderHistory>>(`/api/dashboard/crm/contacts/${encodeURIComponent(contactId)}/older-requests`);
    return { requests, quotes };
  } catch (error) {
    if (error instanceof AppApiHttpError && error.statusCode === 404) return { requests: [], quotes: [] };
    throw error;
  }
}

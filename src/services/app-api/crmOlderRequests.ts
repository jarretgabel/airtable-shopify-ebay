import { listOr404 } from './optionalList';

export interface OlderRequestFile { filename: string; isPhoto: boolean; url: string }
export interface OlderRequestGear { name: string; condition: string | null; notes: string | null; files: OlderRequestFile[] }
/** A quote request from before the app. File links stop working after an hour. */
export interface OlderRequest { id: string; sentAt: string | null; notes: string | null; gear: OlderRequestGear[] }

export async function getOlderRequests(contactId: string): Promise<OlderRequest[]> {
  return (await listOr404<OlderRequest>(`/api/dashboard/crm/contacts/${encodeURIComponent(contactId)}/older-requests`, 'requests')).rows;
}

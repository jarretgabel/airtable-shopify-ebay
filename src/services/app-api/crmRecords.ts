import type { InteractionKind } from './dashboard';
import { listOr404 } from './optionalList';

/** Signal Path CRM: what the team adds to one lead or deal: notes (#68) and photos (#69). None of these routes are built yet. */

export type CrmRecordKind = 'lead' | 'deal';

/** One logged note or contact on a lead or deal, including a lead who isn't a contact. */
export interface CrmRecordInteraction {
  id: string;
  kind: InteractionKind;
  occurredAt: string;
  summary: string | null;
  createdBy: string | null;
  important: boolean;
  /** Emails of the teammates it mentions. */
  mentions: string[];
}

export interface CrmRecordImage {
  id: string;
  url: string;
  filename: string | null;
  uploadedBy: string | null;
  createdAt: string;
}

const recordPath = (kind: CrmRecordKind, id: string, part: string): string => `/api/dashboard/crm/${kind}s/${encodeURIComponent(id)}/${part}`;

export function listCrmRecordInteractions(kind: CrmRecordKind, id: string): Promise<{ ready: boolean; rows: CrmRecordInteraction[] }> {
  return listOr404<CrmRecordInteraction>(recordPath(kind, id, 'interactions'), 'interactions');
}

export function listCrmRecordImages(kind: CrmRecordKind, id: string): Promise<{ ready: boolean; rows: CrmRecordImage[] }> {
  return listOr404<CrmRecordImage>(recordPath(kind, id, 'images'), 'images');
}

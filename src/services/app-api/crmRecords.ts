import type { InteractionKind } from './dashboard';
import { postJson } from './http';
import { listOr404 } from './optionalList';

/** Signal Path CRM: what the team adds to one lead or deal: notes (#68), photos (#69) and follow-ups (#105). A deal also returns what was added to its lead. */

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

/** An open reminder on a lead or deal. */
export interface CrmRecordFollowUp { id: string; dueAt: string; note: string | null; owner: string | null; createdBy: string | null }
export interface CrmNewFollowUp { dueAt: string; note: string; owner: string | null }

const recordPath = (kind: CrmRecordKind, id: string, part: string): string => `/api/dashboard/crm/${kind}s/${encodeURIComponent(id)}/${part}`;

export function listCrmRecordInteractions(kind: CrmRecordKind, id: string): Promise<{ ready: boolean; rows: CrmRecordInteraction[] }> {
  return listOr404<CrmRecordInteraction>(recordPath(kind, id, 'interactions'), 'interactions');
}

export function listCrmRecordImages(kind: CrmRecordKind, id: string): Promise<{ ready: boolean; rows: CrmRecordImage[] }> {
  return listOr404<CrmRecordImage>(recordPath(kind, id, 'images'), 'images');
}

export function listCrmRecordFollowUps(kind: CrmRecordKind, id: string): Promise<{ ready: boolean; rows: CrmRecordFollowUp[] }> {
  return listOr404<CrmRecordFollowUp>(recordPath(kind, id, 'follow-ups'), 'followUps');
}

/** Saves a reminder and returns every open one on the record. */
export async function addCrmRecordFollowUp(kind: CrmRecordKind, id: string, followUp: CrmNewFollowUp): Promise<CrmRecordFollowUp[]> {
  return (await postJson<{ followUps: CrmRecordFollowUp[] }>(recordPath(kind, id, 'follow-ups'), followUp)).followUps;
}

/** Saves a team note and returns every note and contact on the record. */
export async function addCrmRecordNote(kind: CrmRecordKind, id: string, note: { summary: string; important: boolean; mentions: string[] }): Promise<CrmRecordInteraction[]> {
  return (await postJson<{ interactions: CrmRecordInteraction[] }>(recordPath(kind, id, 'interactions'), { kind: 'note', ...note })).interactions;
}

/** Sends one photo straight to storage, then saves it on the record. Returns all of its photos. */
export async function addCrmRecordPhoto(kind: CrmRecordKind, id: string, file: File): Promise<CrmRecordImage[]> {
  const path = recordPath(kind, id, 'images');
  const { upload } = await postJson<{ upload: { storageKey: string; contentType: string; uploadUrl: string } }>(path, { contentType: file.type, sizeBytes: file.size });
  const sent = await fetch(upload.uploadUrl, { method: 'PUT', headers: { 'Content-Type': upload.contentType }, body: file });
  if (!sent.ok) throw new Error(`the upload failed with code ${sent.status}`);
  return (await postJson<{ images: CrmRecordImage[] }>(`${path}/finish`, { storageKey: upload.storageKey, filename: file.name.slice(-200), sizeBytes: file.size })).images;
}

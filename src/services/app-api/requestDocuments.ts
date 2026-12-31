import { listOr404 } from './optionalList';

export interface RequestDocument { filename: string; contentType: string; bytes: number; url: string }

/** Files that aren't photos, sent with the quote request an item came from. The links stop working after an hour. */
export async function getRequestDocuments(recordId: string): Promise<RequestDocument[]> {
  return (await listOr404<RequestDocument>(`/api/records/request-documents/${encodeURIComponent(recordId)}`, 'documents')).rows;
}

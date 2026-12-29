import type { CrmVendor, CrmWant, WantStatus } from './crm';
import { patchJson, postJson } from './http';
import { listOr404 } from './optionalList';

/** Signal Path CRM saves for saved replies (#85), the want list (#87), review requests (#84) and vendors (#90). `ready` is false until the route is deployed. */

export type CrmReplyCategory = 'buying' | 'selling-to-us' | 'shipping' | 'general';

/** `removed` hides it; the row stays, so a removed starter reply doesn't come back. */
export interface CrmReplyInput { title: string; category: CrmReplyCategory; subject: string; body: string; removed?: boolean }

/** A reply the team wrote, or their version of the starter reply named by `starterKey`. */
export interface CrmReply extends CrmReplyInput { id: string; starterKey: string | null; removed: boolean }

export function listCrmReplies(): Promise<{ ready: boolean; rows: CrmReply[] }> {
  return listOr404<CrmReply>('/api/dashboard/crm/replies', 'replies');
}

/** Saves over the reply with this row id, or adds one. Returns every reply. */
export async function saveCrmReply(input: CrmReplyInput, target: { rowId?: string; starterKey?: string }): Promise<CrmReply[]> {
  const path = '/api/dashboard/crm/replies';
  const saved = target.rowId
    ? await patchJson<{ replies: CrmReply[] }>(`${path}/${encodeURIComponent(target.rowId)}`, input)
    : await postJson<{ replies: CrmReply[] }>(path, { ...input, starterKey: target.starterKey });
  return saved.replies;
}

/** What the want form saves. The name, email and phone are only for someone who isn't a saved contact. */
export type CrmWantInput = Pick<CrmWant, 'contactId' | 'brand' | 'model' | 'category' | 'maxPriceCents' | 'notes'> & { personName: string | null; email: string | null; phone: string | null };

export async function addCrmWant(input: CrmWantInput): Promise<CrmWant> {
  return (await postJson<{ want: CrmWant }>('/api/dashboard/crm/wants', input)).want;
}

export async function updateCrmWant(id: string, changes: { status?: WantStatus; details?: CrmWantInput }): Promise<CrmWant> {
  return (await patchJson<{ want: CrmWant }>(`/api/dashboard/crm/wants/${encodeURIComponent(id)}`, changes)).want;
}

/** A buyer someone has already asked for a review. `email` is lower case. */
export interface CrmReviewRequest { email: string; askedAt: string; askedBy: string | null }

export function listCrmReviewRequests(): Promise<{ ready: boolean; rows: CrmReviewRequest[] }> {
  return listOr404<CrmReviewRequest>('/api/dashboard/crm/review-requests', 'requests');
}

/** Marks a buyer as asked, or takes that back with `asked` false. Returns everyone who was asked. */
export async function saveCrmReviewRequest(input: { email: string; personName: string | null; item: string | null; asked: boolean }): Promise<CrmReviewRequest[]> {
  return (await postJson<{ requests: CrmReviewRequest[] }>('/api/dashboard/crm/review-requests', input)).requests;
}

export type CrmVendorInput = Omit<CrmVendor, 'id' | 'updatedAt'>;

/** Saves over the vendor with this id, or adds one. */
export async function saveCrmVendor(input: CrmVendorInput, id?: string): Promise<CrmVendor> {
  const path = '/api/dashboard/crm/vendors';
  return (await (id ? patchJson<{ vendor: CrmVendor }>(`${path}/${encodeURIComponent(id)}`, input) : postJson<{ vendor: CrmVendor }>(path, input))).vendor;
}

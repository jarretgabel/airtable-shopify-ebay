import type { CrmContactProfile } from './dashboard';
import { deleteJson, patchJson, postJson } from './http';

export interface CrmContactInput extends CrmContactProfile { email: string | null }

/** `alreadyContact`: the question's sender was a contact already, so it was linked to them and nothing else was saved. */
export interface CrmContactSaved { contactId: string; alreadyContact: boolean }

/** Pass the Inbox question it was made from, so the question is linked to the contact. */
export function addCrmContact(input: CrmContactInput, inquiryId: string | null = null): Promise<CrmContactSaved> {
  return postJson('/api/dashboard/crm/contacts', { ...input, inquiryId });
}

export function updateCrmContact(contactId: string, input: CrmContactInput): Promise<CrmContactSaved> {
  return patchJson(`/api/dashboard/crm/contacts/${encodeURIComponent(contactId)}`, input);
}

/** Covers every address we know for them. */
export function setCrmMailingList(contactId: string, onList: boolean): Promise<{ onList: boolean }> {
  return postJson(`/api/dashboard/crm/contacts/${encodeURIComponent(contactId)}/mailing-list`, { onList });
}

/** For contacts made by mistake. Refused, with the reason, when anything else in the app belongs to them. */
export function deleteCrmContact(contactId: string): Promise<{ contactId: string }> {
  return deleteJson(`/api/dashboard/crm/contacts/${encodeURIComponent(contactId)}`);
}

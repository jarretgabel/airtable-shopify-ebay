import { createContact, updateContact, type SaveContactResult } from '../../db/crmContacts.js';
import { parseContactProfile, parseInquiryId } from './contactInput.js';
import { conflict, crmHandler, inTransaction, notFound, requireBody, requireUuidParam } from './shared.js';

function answer(result: SaveContactResult): { contactId: string; alreadyContact: boolean } {
  switch (result.status) {
    case 'saved': return { contactId: result.id, alreadyContact: false };
    case 'linked': return { contactId: result.id, alreadyContact: true };
    case 'missing': throw notFound('Contact');
    case 'question-missing': throw notFound('Question');
    case 'question-linked': throw conflict('This question already has a contact. Reload the Inbox to see them');
    case 'email-taken': throw conflict('Another contact already has this email. Search for it in Contacts');
    case 'email-in-use': throw conflict('Their sold items are matched by this email, so it can\'t be changed here');
  }
}

/** Adds a contact (POST) or saves an existing one's profile (PATCH). One function, to stay under the stack's resource limit. */
export const handler = crmHandler('save contact', async (event, pool, user) => {
  if (event.routeKey.startsWith('POST ')) {
    const body = requireBody(event);
    const profile = parseContactProfile(body);
    const inquiryId = parseInquiryId(body);
    return answer(await inTransaction(pool, (db) => createContact(db, profile, inquiryId, user.email)));
  }
  const id = requireUuidParam(event, 'contactId');
  const profile = parseContactProfile(requireBody(event));
  return answer(await inTransaction(pool, (db) => updateContact(db, id, profile, user.email)));
});

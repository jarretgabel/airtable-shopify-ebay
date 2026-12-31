import { createContact, setMailingList, updateContact, type SaveContactResult } from '../../db/crmContacts.js';
import { deleteContact } from '../../db/crmDeleteContact.js';
import { parseContactProfile, parseInquiryId, parseOnMailingList } from './contactInput.js';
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

const joinWords = (words: string[]): string => new Intl.ListFormat('en-US', { type: 'conjunction' }).format(words);

/** Adds a contact (POST), saves an existing one's profile (PATCH), takes them on or off the mailing list, or deletes one made by mistake. One function, to stay under the stack's resource limit. */
export const handler = crmHandler('save contact', async (event, pool, user) => {
  if (event.routeKey === 'POST /api/dashboard/crm/contacts/{contactId}/mailing-list') {
    const contactId = requireUuidParam(event, 'contactId');
    const onList = parseOnMailingList(requireBody(event));
    const result = await inTransaction(pool, (db) => setMailingList(db, contactId, onList, user.email));
    if (result === 'missing') throw notFound('Contact');
    if (result === 'no-email') throw conflict('Add an email first. The mailing list needs one');
    return { onList };
  }
  if (event.routeKey.startsWith('DELETE ')) {
    const contactId = requireUuidParam(event, 'contactId');
    const result = await inTransaction(pool, (db) => deleteContact(db, contactId, user.email));
    if (result.status === 'missing') throw notFound('Contact');
    if (result.status === 'in-use') throw conflict(`This contact can't be deleted because it has ${joinWords(result.reasons)}`);
    return { contactId };
  }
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

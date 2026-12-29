import { getEmailThread, listEmailMessages, listEmailThreads, listMailboxes, updateEmailThread } from '../../db/crmEmail.js';
import { parseEmailThreadChanges } from './emailInput.js';
import { crmHandler, inTransaction, notFound, requireBody, requireUuidParam } from './shared.js';

const BASE = '/api/dashboard/crm';

/** Mailboxes and email conversations. One function, to stay under the stack's resource limit. It never writes to a mailbox. */
export const handler = crmHandler('handle email', async (event, pool, user) => {
  switch (event.routeKey) {
    case `GET ${BASE}/mailboxes`: return { mailboxes: await listMailboxes(pool) };
    case `GET ${BASE}/email/threads`: return { threads: await listEmailThreads(pool) };
    case `GET ${BASE}/email/threads/{threadId}`: {
      const id = requireUuidParam(event, 'threadId');
      if (!(await getEmailThread(pool, id))) throw notFound('Conversation');
      return { messages: await listEmailMessages(pool, id) };
    }
    case `PATCH ${BASE}/email/threads/{threadId}`: {
      const id = requireUuidParam(event, 'threadId');
      const changes = parseEmailThreadChanges(requireBody(event));
      if (!(await inTransaction(pool, (db) => updateEmailThread(db, id, changes, user.email)))) throw notFound('Conversation');
      return { thread: await getEmailThread(pool, id) };
    }
    default: throw notFound('Route');
  }
});

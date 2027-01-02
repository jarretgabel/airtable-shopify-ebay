import { listOlderQuotes } from '../../db/olderQuotes.js';
import { contactEmails, listOlderRequests } from '../../db/olderRequests.js';
import { getMediaStoreFromEnv } from '../../providers/media/mediaStore.js';
import { crmHandler, notFound, requireUuidParam } from './shared.js';

export const handler = crmHandler('load older quote requests', async (event, pool) => {
  const emails = await contactEmails(pool, requireUuidParam(event, 'contactId'));
  if (!emails) throw notFound('Contact');
  const media = getMediaStoreFromEnv();
  const [requests, quotes] = await Promise.all([listOlderRequests(pool, media, emails), listOlderQuotes(pool, media, emails)]);
  return { requests, quotes };
});

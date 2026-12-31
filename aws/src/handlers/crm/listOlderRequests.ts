import { listOlderRequests } from '../../db/olderRequests.js';
import { getMediaStoreFromEnv } from '../../providers/media/mediaStore.js';
import { crmHandler, notFound, requireUuidParam } from './shared.js';

export const handler = crmHandler('load older quote requests', async (event, pool) => {
  const requests = await listOlderRequests(pool, getMediaStoreFromEnv(), requireUuidParam(event, 'contactId'));
  if (!requests) throw notFound('Contact');
  return { requests };
});

import { listDuplicates, markDifferent } from '../../db/crmDuplicates.js';
import { mergeContacts, undoMerge } from '../../db/crmMerges.js';
import { parseDifferent, parseMerge } from './mergeInput.js';
import { conflict, crmHandler, inTransaction, notFound, requireBody, requireUuidParam } from './shared.js';

const BASE = '/api/dashboard/crm';

/** Possible duplicates, merging and undo. One function, to stay under the stack's resource limit. */
export const handler = crmHandler('handle duplicate contacts', async (event, pool, user) => {
  const by = user.email;
  switch (event.routeKey) {
    case `GET ${BASE}/duplicates`: return listDuplicates(pool);
    case `POST ${BASE}/duplicates/different`: {
      await markDifferent(pool, parseDifferent(requireBody(event)), by);
      return { saved: true };
    }
    case `POST ${BASE}/merges`: {
      const { keepId, mergeIds } = parseMerge(requireBody(event));
      const result = await inTransaction(pool, (db) => mergeContacts(db, keepId, mergeIds, by));
      switch (result.status) {
        case 'merged': return { mergeIds: result.mergeIds };
        case 'missing': throw notFound('Contact');
        case 'already-merged': throw conflict('One of these contacts was already merged. Reload the page');
        case 'keep-one-with-email': throw conflict('Keep the contact that has an email');
      }
      break;
    }
    case `POST ${BASE}/merges/{mergeId}/undo`: {
      const mergeId = requireUuidParam(event, 'mergeId');
      const result = await inTransaction(pool, (db) => undoMerge(db, mergeId, by));
      if (result === 'missing') throw notFound('Merge');
      if (result === 'merged-since') throw conflict('The contact you kept has since been merged into another one. Undo that merge first');
      return { undone: true };
    }
  }
  throw notFound('Route');
});

import { listOptions, saveOptions } from '../../db/crmOptions.js';
import { parseOptions } from './leadInput.js';
import { crmHandler, inTransaction, notFound, requireBody } from './shared.js';

/** The lists in CRM settings. A save replaces one whole list, so reordering and removing happen together or not at all. */
export const handler = crmHandler('handle a CRM settings request', async (event, pool, user) => {
  if (event.routeKey === 'PATCH /api/dashboard/crm/options/{kind}') {
    const { kind, entries } = parseOptions(event.pathParameters?.kind, requireBody(event));
    await inTransaction(pool, (db) => saveOptions(db, kind, entries, user.email));
  } else if (event.routeKey !== 'GET /api/dashboard/crm/options') {
    throw notFound('Route');
  }
  return { options: await listOptions(pool) };
});

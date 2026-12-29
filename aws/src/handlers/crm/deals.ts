import { addDealInteraction, createDeal, findLeadDeal, getDeal, listDealInteractions, listDeals, missingRecords, updateDeal } from '../../db/crmDeals.js';
import { addRecordFollowUp, listRecordFollowUps } from '../../db/crmFollowUps.js';
import { ensureLead } from '../../db/crmLeads.js';
import { parseDealChanges, parseNewDeal } from './dealInput.js';
import { parseFollowUp, parseInteraction } from './leadInput.js';
import { finishPhoto, presentPhotos, startPhoto } from './recordPhotos.js';
import { badRequest, conflict, crmHandler, inTransaction, notFound, requireBody, requireUuidParam } from './shared.js';

const BASE = '/api/dashboard/crm/deals';

/** Deals, with their notes, follow-ups and photos. A deal made with a `leadKey` also marks that lead as converted. */
export const handler = crmHandler('handle a deal request', async (event, pool, user) => {
  const route = event.routeKey;
  if (route === `GET ${BASE}`) return { deals: await listDeals(pool) };
  if (route === `POST ${BASE}`) {
    const { deal, leadKey } = parseNewDeal(requireBody(event));
    return { deal: await inTransaction(pool, async (db) => {
      if ((await missingRecords(db, deal.itemRecordIds)).length > 0) throw badRequest('Some of this gear no longer exists. Reload and try again', 'CRM_INVALID_BODY');
      const leadId = leadKey ? await ensureLead(db, leadKey, user.email) : null;
      if (leadKey && !leadId) throw notFound('Lead');
      if (leadId && await findLeadDeal(db, leadId)) throw conflict('This lead is already a deal');
      return getDeal(db, await createDeal(db, deal, leadId, user.email));
    }) };
  }

  const id = requireUuidParam(event, 'dealId');
  if (route === `PATCH ${BASE}/{dealId}`) {
    const body = requireBody(event);
    return { deal: await inTransaction(pool, async (db) => {
      const before = await getDeal(db, id);
      if (!before) throw notFound('Deal');
      await updateDeal(db, id, parseDealChanges(body, before), user.email);
      return getDeal(db, id);
    }) };
  }

  if (!(await getDeal(pool, id))) throw notFound('Deal');
  if (route === `GET ${BASE}/{dealId}/interactions`) return { interactions: await listDealInteractions(pool, id) };
  if (route === `POST ${BASE}/{dealId}/interactions`) {
    await addDealInteraction(pool, id, parseInteraction(requireBody(event)), user.email);
    return { interactions: await listDealInteractions(pool, id) };
  }
  if (route === `GET ${BASE}/{dealId}/follow-ups`) return { followUps: await listRecordFollowUps(pool, 'deal', id) };
  if (route === `POST ${BASE}/{dealId}/follow-ups`) {
    await addRecordFollowUp(pool, 'deal', id, parseFollowUp(requireBody(event)), user.email);
    return { followUps: await listRecordFollowUps(pool, 'deal', id) };
  }
  if (route === `GET ${BASE}/{dealId}/images`) return { images: await presentPhotos(pool, 'deal', id) };
  if (route === `POST ${BASE}/{dealId}/images`) return { upload: await startPhoto('deal', id, requireBody(event)) };
  if (route === `POST ${BASE}/{dealId}/images/finish`) {
    await finishPhoto(pool, 'deal', id, requireBody(event), user.email);
    return { images: await presentPhotos(pool, 'deal', id) };
  }
  throw notFound('Route');
});

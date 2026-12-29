import { addRecordFollowUp, listRecordFollowUps } from '../../db/crmFollowUps.js';
import {
  addLeadInteraction, createHandLead, ensureLead, findLeadId, getLead, listLeadInteractions, listLeads, listStatusEvents, updateHandLead, updateLead,
} from '../../db/crmLeads.js';
import { listLeadTriage, saveTriageFeedback } from '../../db/crmLeadTriage.js';
import { listLeadValues, saveValueFeedback } from '../../db/crmLeadValues.js';
import type { Queryable } from '../../db/sellersSummary.js';
import { requirePathParam } from '../../shared/http.js';
import { parseDateParam, parseFollowUp, parseHandLead, parseInteraction, parseLeadChanges, parseTriageFeedback, parseValueFeedback } from './leadInput.js';
import { finishPhoto, presentPhotos, startPhoto } from './recordPhotos.js';
import { badRequest, conflict, crmHandler, inTransaction, notFound, requireBody } from './shared.js';

const BASE = '/api/dashboard/crm';

/**
 * Leads, their notes, follow-ups and photos, and status history. `{leadKey}` is a lead id or the key the Leads page groups by
 * (Pick Up ID or record id); the first save on a quote request creates its lead.
 */
export const handler = crmHandler('handle a lead request', async (event, pool, user) => {
  const route = event.routeKey;
  if (route === `GET ${BASE}/leads`) return { leads: await listLeads(pool) };
  if (route === `GET ${BASE}/status-events`) {
    const query = event.queryStringParameters ?? {};
    return { events: await listStatusEvents(pool, parseDateParam(query.from, 'from'), parseDateParam(query.to, 'to')) };
  }
  if (route === `POST ${BASE}/leads`) {
    const input = parseHandLead(requireBody(event));
    return { lead: await getLead(pool, await inTransaction(pool, (db) => createHandLead(db, input, user.email))) };
  }

  if (route === `GET ${BASE}/lead-triage`) return { triage: await listLeadTriage(pool) };
  if (route === `GET ${BASE}/lead-values`) return { values: await listLeadValues(pool) };

  const key = requirePathParam(event, 'leadKey', 'crm', 'CRM_MISSING_PARAM');
  const save = <T>(run: (db: Queryable, leadId: string) => Promise<T>): Promise<T> => inTransaction(pool, async (db) => {
    const leadId = await ensureLead(db, key, user.email);
    if (!leadId) throw notFound('Lead');
    return run(db, leadId);
  });

  if (route === `PATCH ${BASE}/leads/{leadKey}`) {
    const { details, ...changes } = parseLeadChanges(requireBody(event));
    return { lead: await save(async (db, id) => {
      if (details && !(await updateHandLead(db, id, details, user.email))) throw badRequest('Only a lead added by hand can be edited here', 'CRM_INVALID_BODY');
      if (changes.status && (await getLead(db, id))?.dealId) throw conflict('This lead is already a deal, so its status stays');
      await updateLead(db, id, changes, user.email);
      return getLead(db, id);
    }) };
  }
  if (route === `POST ${BASE}/leads/{leadKey}/triage-feedback`) {
    // Not `save`: an opinion on the check must not create or change a lead.
    const triage = await saveTriageFeedback(pool, key, parseTriageFeedback(requireBody(event)), user.email);
    if (!triage) throw notFound('Lead check');
    return { triage };
  }
  if (route === `POST ${BASE}/leads/{leadKey}/value-feedback`) {
    // The same goes for an opinion on the estimate.
    const value = await saveValueFeedback(pool, key, parseValueFeedback(requireBody(event)), user.email);
    if (!value) throw notFound('Value estimate');
    return { value };
  }
  if (route === `GET ${BASE}/leads/{leadKey}/interactions`) {
    const id = await findLeadId(pool, key);
    return { interactions: id ? await listLeadInteractions(pool, id) : [] };
  }
  if (route === `POST ${BASE}/leads/{leadKey}/interactions`) {
    const input = parseInteraction(requireBody(event));
    return { interactions: await save(async (db, id) => { await addLeadInteraction(db, id, input, user.email); return listLeadInteractions(db, id); }) };
  }
  if (route === `GET ${BASE}/leads/{leadKey}/follow-ups`) {
    const id = await findLeadId(pool, key);
    return { followUps: id ? await listRecordFollowUps(pool, 'lead', id) : [] };
  }
  if (route === `POST ${BASE}/leads/{leadKey}/follow-ups`) {
    const input = parseFollowUp(requireBody(event));
    return { followUps: await save(async (db, id) => { await addRecordFollowUp(db, 'lead', id, input, user.email); return listRecordFollowUps(db, 'lead', id); }) };
  }
  if (route === `GET ${BASE}/leads/{leadKey}/images`) {
    const id = await findLeadId(pool, key);
    return { images: id ? await presentPhotos(pool, 'lead', id) : [] };
  }
  if (route === `POST ${BASE}/leads/{leadKey}/images`) {
    const body = requireBody(event);
    return { upload: await startPhoto('lead', await save(async (_db, id) => id), body) };
  }
  if (route === `POST ${BASE}/leads/{leadKey}/images/finish`) {
    const body = requireBody(event);
    const id = await findLeadId(pool, key);
    if (!id) throw notFound('Lead');
    await finishPhoto(pool, 'lead', id, body, user.email);
    return { images: await presentPhotos(pool, 'lead', id) };
  }
  throw notFound('Route');
});

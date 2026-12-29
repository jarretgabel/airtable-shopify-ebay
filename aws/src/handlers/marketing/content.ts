import { addContent, addFact, listContent, listFacts, unknownFacts, updateContent, updateFact } from '../../db/marketing.js';
import type { Queryable } from '../../db/sellersSummary.js';
import { requirePathParam } from '../../shared/http.js';
import { badRequest, crmHandler, inTransaction, notFound, requireBody } from '../crm/shared.js';
import { parseContent, parseContentChanges, parseFact, parseFactChanges, parseId } from './contentInput.js';

const BASE = '/api/marketing';

const todayInNewYork = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

async function checkFacts(db: Queryable, ids: string[] | undefined): Promise<void> {
  const unknown = ids?.length ? await unknownFacts(db, ids) : [];
  if (unknown.length) throw badRequest(`Not in the facts library: ${unknown.join(', ')}`, 'MARKETING_UNKNOWN_FACT');
}

/** The content plan and the facts library, for people with the SEO pages: today that is full-access roles only. One function, to stay under the stack's resource limit. */
export const handler = crmHandler('handle a marketing request', async (event, pool, user) => {
  const by = user.email;
  const idParam = (name: string): string => parseId(requirePathParam(event, name, 'crm', 'MARKETING_MISSING_PARAM'), name);

  switch (event.routeKey) {
    case `GET ${BASE}/content`:
      return { items: await listContent(pool) };
    case `POST ${BASE}/content`: {
      const input = parseContent(requireBody(event));
      const id = await inTransaction(pool, async (db) => { await checkFacts(db, input.factIds); return addContent(db, input, by); });
      return { item: (await listContent(pool, id))[0] };
    }
    case `PATCH ${BASE}/content/{contentId}`: {
      const id = idParam('contentId');
      const changes = parseContentChanges(requireBody(event));
      const found = await inTransaction(pool, async (db) => { await checkFacts(db, changes.factIds); return updateContent(db, id, changes, by); });
      if (!found) throw notFound('Article');
      return { item: (await listContent(pool, id))[0] };
    }

    case `GET ${BASE}/facts`:
      return { facts: await listFacts(pool) };
    case `POST ${BASE}/facts`: {
      const input = parseFact(requireBody(event));
      const id = await inTransaction(pool, (db) => addFact(db, input, by));
      return { fact: (await listFacts(pool, id))[0] };
    }
    case `PATCH ${BASE}/facts/{factId}`: {
      const id = idParam('factId');
      const changes = parseFactChanges(requireBody(event));
      const editor = { email: by, name: user.name?.trim() || by, day: todayInNewYork() };
      const result = await inTransaction(pool, (db) => updateFact(db, id, changes, editor));
      if (result === 'missing') throw notFound('Fact');
      if (result === 'needs-answer') throw badRequest('Add the answer before confirming it', 'MARKETING_FACT_NEEDS_ANSWER');
      return { fact: (await listFacts(pool, id))[0] };
    }
    default:
      throw notFound('Route');
  }
});

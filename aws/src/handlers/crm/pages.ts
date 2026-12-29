import { addReply, listReplies, updateReply } from '../../db/crmReplies.js';
import { listReviewRequests, saveReviewRequest } from '../../db/crmReviewRequests.js';
import { addVendor, listVendors, updateVendor, vendorNameTaken } from '../../db/crmVendors.js';
import { addWant, listWants, updateWant } from '../../db/crmWants.js';
import type { Queryable } from '../../db/sellersSummary.js';
import { parseReply, parseReviewRequest, parseVendor, parseWant, parseWantChanges } from './pagesInput.js';
import { badRequest, crmHandler, inTransaction, notFound, requireBody, requireUuidParam } from './shared.js';

const BASE = '/api/dashboard/crm';

/** The smaller CRM pages: saved replies, the want list, review requests and vendors. One function, to stay under the stack's resource limit. */
export const handler = crmHandler('handle a CRM page request', async (event, pool, user) => {
  const by = user.email;
  const save = <T>(run: (db: Queryable) => Promise<T>): Promise<T> => inTransaction(pool, run);
  /** Saves over the row in the path and returns its id. */
  const change = async (param: string, what: string, run: (db: Queryable, id: string) => Promise<boolean>): Promise<string> => {
    const id = requireUuidParam(event, param);
    if (!(await save((db) => run(db, id)))) throw notFound(what);
    return id;
  };
  const checkVendorName = async (db: Queryable, name: string, exceptId: string | null) => {
    if (await vendorNameTaken(db, name, exceptId)) throw badRequest(`${name} is already a vendor`, 'CRM_VENDOR_EXISTS');
  };

  switch (event.routeKey) {
    case `GET ${BASE}/replies`:
      return { replies: await listReplies(pool) };
    case `POST ${BASE}/replies`: {
      const { input, starterKey } = parseReply(requireBody(event));
      await save((db) => addReply(db, input, starterKey, by));
      return { replies: await listReplies(pool) };
    }
    case `PATCH ${BASE}/replies/{replyId}`: {
      const { input } = parseReply(requireBody(event));
      await change('replyId', 'Saved reply', (db, id) => updateReply(db, id, input, by));
      return { replies: await listReplies(pool) };
    }

    case `GET ${BASE}/wants`:
      return { wants: await listWants(pool) };
    case `POST ${BASE}/wants`: {
      const input = parseWant(requireBody(event));
      return { want: (await listWants(pool, await save((db) => addWant(db, input, by))))[0] };
    }
    case `PATCH ${BASE}/wants/{wantId}`: {
      const changes = parseWantChanges(requireBody(event));
      return { want: (await listWants(pool, await change('wantId', 'Want', (db, id) => updateWant(db, id, changes, by))))[0] };
    }

    case `GET ${BASE}/review-requests`:
      return { requests: await listReviewRequests(pool) };
    case `POST ${BASE}/review-requests`: {
      const input = parseReviewRequest(requireBody(event));
      await save((db) => saveReviewRequest(db, input, by));
      return { requests: await listReviewRequests(pool) };
    }

    case `GET ${BASE}/vendors`:
      return { vendors: await listVendors(pool) };
    case `POST ${BASE}/vendors`: {
      const input = parseVendor(requireBody(event));
      const id = await save(async (db) => { await checkVendorName(db, input.name, null); return addVendor(db, input, by); });
      return { vendor: (await listVendors(pool, id))[0] };
    }
    case `PATCH ${BASE}/vendors/{vendorId}`: {
      const input = parseVendor(requireBody(event));
      const id = await change('vendorId', 'Vendor', async (db, vendorId) => { await checkVendorName(db, input.name, vendorId); return updateVendor(db, vendorId, input, by); });
      return { vendor: (await listVendors(pool, id))[0] };
    }
    default:
      throw notFound('Route');
  }
});

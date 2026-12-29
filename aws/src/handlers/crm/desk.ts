import {
  createInquiry, createPickup, createTradeIn, getInquiry, getPickup, getTradeIn, listInquiries, listPickups, listTradeIns, updateInquiry, updatePickup, updateTradeIn,
} from '../../db/crmDesk.js';
import { parseInquiry, parseInquiryChanges, parseListingRef, parsePickup, parsePickupChanges, parseTradeIn } from './deskInput.js';
import { draftInquiryAnswer, listListings } from './draftAnswer.js';
import { crmHandler, inTransaction, notFound, requireBody, requireUuidParam } from './shared.js';

const BASE = '/api/dashboard/crm';

/** Pickups, trade-ins and Inbox questions, with draft answers. One function for all of them, to stay under the stack's resource limit. */
export const handler = crmHandler('handle a pickup, trade-in or question', async (event, pool, user) => {
  const by = user.email;
  switch (event.routeKey) {
    case `GET ${BASE}/pickups`: return { pickups: await listPickups(pool) };
    case `POST ${BASE}/pickups`: {
      const input = parsePickup(requireBody(event));
      return { pickup: await getPickup(pool, await inTransaction(pool, (db) => createPickup(db, input, by))) };
    }
    case `PATCH ${BASE}/pickups/{pickupId}`: {
      const id = requireUuidParam(event, 'pickupId');
      const changes = parsePickupChanges(requireBody(event));
      if (!(await inTransaction(pool, (db) => updatePickup(db, id, changes, by)))) throw notFound('Pickup');
      return { pickup: await getPickup(pool, id) };
    }
    case `GET ${BASE}/trade-ins`: return { tradeIns: await listTradeIns(pool) };
    case `POST ${BASE}/trade-ins`: {
      const input = parseTradeIn(requireBody(event));
      return { tradeIn: await getTradeIn(pool, await inTransaction(pool, (db) => createTradeIn(db, input, by))) };
    }
    case `PATCH ${BASE}/trade-ins/{tradeInId}`: {
      const id = requireUuidParam(event, 'tradeInId');
      const input = parseTradeIn(requireBody(event));
      if (!(await inTransaction(pool, (db) => updateTradeIn(db, id, input, by)))) throw notFound('Trade-in');
      return { tradeIn: await getTradeIn(pool, id) };
    }
    case `GET ${BASE}/inquiries`: return { inquiries: await listInquiries(pool) };
    case `POST ${BASE}/inquiries`: {
      const input = parseInquiry(requireBody(event));
      return { inquiry: await getInquiry(pool, await inTransaction(pool, (db) => createInquiry(db, input, by))) };
    }
    case `PATCH ${BASE}/inquiries/{inquiryId}`: {
      const id = requireUuidParam(event, 'inquiryId');
      const changes = parseInquiryChanges(requireBody(event));
      if (!(await inTransaction(pool, (db) => updateInquiry(db, id, changes, by)))) throw notFound('Question');
      return { inquiry: await getInquiry(pool, id) };
    }
    case `GET ${BASE}/listings`: return listListings();
    // Answers with a draft and saves nothing. A person edits it and sends it themselves.
    case `POST ${BASE}/inquiries/{inquiryId}/draft`: {
      const id = requireUuidParam(event, 'inquiryId');
      return { draft: await draftInquiryAnswer(pool, id, parseListingRef(requireBody(event))) };
    }
    default: throw notFound('Route');
  }
});

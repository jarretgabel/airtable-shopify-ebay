import { listDueFollowUps } from '../../db/crmFollowUps.js';
import { parseDaysAhead } from './leadInput.js';
import { crmHandler } from './shared.js';

export const handler = crmHandler('list due follow-ups', async (event, pool) => ({ followUps: await listDueFollowUps(pool, parseDaysAhead(event.queryStringParameters?.days)) }));

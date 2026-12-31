import { createHash } from 'node:crypto';
import { listTriageCandidates, MAX_FAILURES, saveFailure, saveVerdict } from '../../db/crmLeadTriage.js';
import { listPastSales, listValueCandidates, saveItemValue, saveValueFailure } from '../../db/crmLeadValues.js';
import { getPostgresPool } from '../../db/pool.js';
import type { Queryable } from '../../db/sellersSummary.js';
import { describeLead, LEAD_TRIAGE_MODEL, triageLead, type TriageLead, type TriageVerdict } from '../../providers/ai/leadTriage.js';
import { LEAD_TRIAGE_SYSTEM_PROMPT } from '../../providers/ai/leadTriagePrompt.js';
import { describeItem, estimateValue, LEAD_VALUE_MODEL, type ItemValue, type ValueItem } from '../../providers/ai/leadValue.js';
import type { PastSale } from '../../providers/ai/pastSales.js';
import { logError } from '../../shared/logging.js';
import { getOptionalSecret } from '../../shared/secrets.js';
import { askEach, type AskRun } from './askQueue.js';

const MAX_LEADS = 150;
const MAX_ITEMS = 300;

const hashOf = (text: string) => createHash('sha256').update(text).digest('hex');
/** Includes the instructions, so waiting leads are checked again when those change. */
export const leadHash = (lead: TriageLead, instructions = LEAD_TRIAGE_SYSTEM_PROMPT) => hashOf(`${instructions}\n${describeLead(lead)}`);
/** Never asked, the gear or the instructions have changed, or the last answer was unusable and there are tries left. */
const isDue = ({ hash, checkedHash, failures }: { hash: string; checkedHash: string | null; failures: number }) => hash !== checkedHash || (failures > 0 && failures < MAX_FAILURES);

export async function runLeadTriage(db: Queryable, ask: (lead: TriageLead) => Promise<TriageVerdict> = triageLead, now?: () => number): Promise<AskRun> {
  const todo = (await listTriageCandidates(db)).map((candidate) => ({ ...candidate, hash: leadHash(candidate.lead) })).filter(isDue);
  return askEach(todo, {
    ask: ({ lead }) => ask(lead),
    save: ({ ref, hash }, verdict) => saveVerdict(db, ref, hash, LEAD_TRIAGE_MODEL, verdict),
    fail: ({ ref, hash }) => saveFailure(db, ref, hash, LEAD_TRIAGE_MODEL),
    max: MAX_LEADS, label: 'Lead triage', now,
  });
}

/** Items are priced one by one, because that is how the accuracy was measured. */
export async function runLeadValues(db: Queryable, ask: (item: ValueItem, sales: PastSale[]) => Promise<ItemValue> = estimateValue, now?: () => number): Promise<AskRun> {
  const todo = (await listValueCandidates(db)).flatMap((candidate) => {
    const gear = describeItem(candidate.item);
    return gear ? [{ ...candidate, hash: hashOf(gear) }] : [];
  }).filter(isDue);
  const sales = todo.length > 0 ? await listPastSales(db) : [];
  return askEach(todo, {
    ask: ({ item }) => ask(item, sales),
    save: ({ ref, hash }, value) => saveItemValue(db, ref, hash, LEAD_VALUE_MODEL, value),
    fail: ({ ref, hash }) => saveValueFailure(db, ref, hash, LEAD_VALUE_MODEL),
    max: MAX_ITEMS, label: 'Value estimate', now,
  });
}

/** Scheduled hourly. Only writes the two checks' own tables, and one failing doesn't stop the other. */
export async function handler(): Promise<{ triage: AskRun | null; values: AskRun | null } | { skipped: string }> {
  if (!getOptionalSecret('DATABASE_URL') || !getOptionalSecret('ANTHROPIC_API_KEY')) return { skipped: 'not configured' };
  const db = getPostgresPool();
  const attempt = (name: string, run: Promise<AskRun>) => run.catch((error: unknown) => { logError(`${name} failed`, error); return null; });
  const triage = await attempt('Lead triage', runLeadTriage(db));
  const values = await attempt('Value estimate', runLeadValues(db));
  console.info('Lead checks', { triage, values });
  return { triage, values };
}

import { createHash } from 'node:crypto';
import { listTriageCandidates, MAX_FAILURES, saveFailure, saveVerdict, type TriageCandidate } from '../../db/crmLeadTriage.js';
import { getPostgresPool } from '../../db/pool.js';
import type { Queryable } from '../../db/sellersSummary.js';
import { describeLead, LEAD_TRIAGE_MODEL, triageLead, type TriageLead, type TriageVerdict } from '../../providers/ai/leadTriage.js';
import { HttpError } from '../../shared/errors.js';
import { logError } from '../../shared/logging.js';
import { getOptionalSecret } from '../../shared/secrets.js';

const AT_ONCE = 4;
const MAX_PER_RUN = 150;
const TIME_BUDGET_MS = 200_000;
/** The provider being down or refusing the key would fail every lead, so give up until the next run. */
const MAX_PROVIDER_ERRORS = 4;

const hashOf = (lead: TriageLead) => createHash('sha256').update(describeLead(lead)).digest('hex');

export interface TriageRun { waiting: number; checked: number; unusable: number; providerErrors: number }

export async function runLeadTriage(db: Queryable, ask: (lead: TriageLead) => Promise<TriageVerdict> = triageLead, now: () => number = Date.now): Promise<TriageRun> {
  const todo = (await listTriageCandidates(db))
    .map((candidate): TriageCandidate & { hash: string } => ({ ...candidate, hash: hashOf(candidate.lead) }))
    .filter(({ hash, checkedHash, failures }) => hash !== checkedHash || (failures > 0 && failures < MAX_FAILURES));
  const run: TriageRun = { waiting: todo.length, checked: 0, unusable: 0, providerErrors: 0 };
  const queue = todo.slice(0, MAX_PER_RUN);
  const stopAt = now() + TIME_BUDGET_MS;

  const work = async () => {
    while (queue.length > 0 && run.providerErrors < MAX_PROVIDER_ERRORS && now() < stopAt) {
      const { ref, lead, hash } = queue.shift()!;
      let verdict: TriageVerdict;
      try {
        verdict = await ask(lead);
      } catch (error) {
        if (error instanceof HttpError && error.code === 'AI_INVALID_RESPONSE') {
          run.unusable += 1;
          await saveFailure(db, ref, hash, LEAD_TRIAGE_MODEL);
        } else {
          run.providerErrors += 1;
          logError('Lead triage could not reach the AI provider', error);
        }
        continue;
      }
      await saveVerdict(db, ref, hash, LEAD_TRIAGE_MODEL, verdict);
      run.checked += 1;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return run;
}

/** Scheduled hourly. Only writes to crm_lead_triage. */
export async function handler(): Promise<TriageRun | { skipped: string }> {
  if (!getOptionalSecret('DATABASE_URL') || !getOptionalSecret('ANTHROPIC_API_KEY')) return { skipped: 'not configured' };
  const run = await runLeadTriage(getPostgresPool());
  console.info('Lead triage', run);
  return run;
}

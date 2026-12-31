import { useEffect, useState } from 'react';
import { crmAppApi } from '@/services/app-api';
import { loadPendingReviewQueue } from '@/services/usedGearQueue';
import { buildLeads, combineLeads, LEAD_FIELDS } from './leads';
import type { QuietLeads } from './nudges';
import { loadEmail } from './useEmail';

type QuietLoad = { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: QuietLeads };

/** Open leads and what counts as contact. All or nothing: without the statuses or emails, leads someone already handled would look quiet. */
async function loadQuietLeads(): Promise<QuietLeads> {
  const [pending, saved, email] = await Promise.all([loadPendingReviewQueue(LEAD_FIELDS), crmAppApi.listCrmLeadStates(), loadEmail()]);
  if (!saved.ready) throw new Error('Lead statuses are not available.');
  return {
    leads: combineLeads(buildLeads(pending, true), saved.rows),
    states: new Map(saved.rows.map((row) => [row.submissionKey ?? row.id ?? '', row])),
    threads: email.ready ? email.threads : [],
    mailbox: email.ready,
  };
}

export function useQuietLeads(enabled: boolean): QuietLoad {
  const [load, setLoad] = useState<QuietLoad>({ status: 'loading' });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadQuietLeads()
      .then((value) => { if (!cancelled) setLoad({ status: 'ready', value }); })
      .catch(() => { if (!cancelled) setLoad({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [enabled]);

  return load;
}

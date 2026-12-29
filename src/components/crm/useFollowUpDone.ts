import { useState } from 'react';
import { crmAppApi } from '@/services/app-api';
import { AppApiHttpError } from '@/services/app-api/errors';
import type { FollowUpRow } from './followUpList';
import { refreshDueFollowUps } from './useDueFollowUps';

export interface FollowUpDone {
  /** The follow-up being saved; one at a time. */
  savingId: string | null;
  error: string | null;
  message: string | null;
  mark: (row: Pick<FollowUpRow, 'id' | 'note'>, who: string) => void;
}

/** Marks a follow-up done with one click, then drops it from the list and the sidebar count. */
export function useFollowUpDone(onDone: (id: string) => void): FollowUpDone {
  const [state, setState] = useState<Omit<FollowUpDone, 'mark'>>({ savingId: null, error: null, message: null });
  const mark = (row: Pick<FollowUpRow, 'id' | 'note'>, who: string) => {
    if (state.savingId) return;
    setState({ savingId: row.id, error: null, message: null });
    crmAppApi.closeCrmFollowUp(row.id, 'done')
      // 404 means a teammate already closed it, so it leaves this list too.
      .catch((error: unknown) => { if (!(error instanceof AppApiHttpError && error.statusCode === 404)) throw error; })
      .then(() => {
        setState({ savingId: null, error: null, message: `Done: ${who}${row.note ? `, ${row.note}` : ''}` });
        onDone(row.id);
        refreshDueFollowUps();
      })
      .catch((error: unknown) => setState({ savingId: null, message: null, error: `Could not mark it done (${error instanceof Error ? error.message : 'unknown error'}).` }));
  };
  return { ...state, mark };
}

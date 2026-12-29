import { useCallback, useEffect, useMemo, useState } from 'react';
import { crmAppApi } from '@/services/app-api';
import type { CrmReply, CrmReplyInput } from '@/services/app-api/crm';
import { mergeReplies, STARTER_REPLIES, type SavedReply } from './savedReplies';

export interface SavedReplies {
  /** Null while they load. The starter set when they could not. */
  replies: SavedReply[] | null;
  /** They could not load, so the team's own edits are missing. */
  failed: boolean;
  /** False until the database has the table; then nothing can be saved. */
  ready: boolean;
  retry: () => void;
  /** Saves over `reply`, or adds a new one. */
  save: (input: CrmReplyInput, reply?: SavedReply) => Promise<void>;
}

/** The team's saved replies, for their own page and every place that offers one. */
export function useSavedReplies(): SavedReplies {
  const [state, setState] = useState<{ rows: CrmReply[] | null; failed: boolean; ready: boolean }>({ rows: null, failed: false, ready: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ rows: null, failed: false, ready: true });
    crmAppApi.listCrmReplies()
      .then(({ ready, rows }) => { if (!cancelled) setState({ rows, failed: false, ready }); })
      .catch(() => { if (!cancelled) setState({ rows: null, failed: true, ready: true }); });
    return () => { cancelled = true; };
  }, [attempt]);

  const save = useCallback(async (input: CrmReplyInput, reply?: SavedReply) => {
    const rows = await crmAppApi.saveCrmReply(input, { rowId: reply?.rowId, starterKey: reply?.starterKey });
    setState({ rows, failed: false, ready: true });
  }, []);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const replies = useMemo(() => (state.rows ? mergeReplies(state.rows) : state.failed ? STARTER_REPLIES : null), [state]);
  return { replies, failed: state.failed, ready: state.ready, retry, save };
}

/** Shown beside a picker when the team's own replies are missing. */
export const REPLIES_FAILED_NOTE = 'The team\'s saved replies could not load. These are the starter ones.';

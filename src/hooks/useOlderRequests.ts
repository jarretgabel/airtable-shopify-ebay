import { useEffect, useState } from 'react';
import { getOlderRequests, type OlderHistory } from '@/services/app-api/crmOlderRequests';

/** File links last an hour, so an open page gets new ones before then. */
const REFRESH_MS = 50 * 60 * 1000;

const EMPTY = { requests: [], quotes: [], failed: false };

export function useOlderRequests(contactId: string): OlderHistory & { failed: boolean } {
  const [state, setState] = useState<OlderHistory & { failed: boolean }>(EMPTY);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      getOlderRequests(contactId)
        .then((history) => { if (!cancelled) setState({ ...history, failed: false }); })
        .catch(() => { if (!cancelled) setState({ ...EMPTY, failed: true }); });
    };
    setState(EMPTY);
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [contactId]);

  return state;
}

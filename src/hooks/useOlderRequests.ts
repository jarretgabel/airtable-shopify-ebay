import { useEffect, useState } from 'react';
import { getOlderRequests, type OlderRequest } from '@/services/app-api/crmOlderRequests';

/** File links last an hour, so an open page gets new ones before then. */
const REFRESH_MS = 50 * 60 * 1000;

export function useOlderRequests(contactId: string): { requests: OlderRequest[]; failed: boolean } {
  const [state, setState] = useState<{ requests: OlderRequest[]; failed: boolean }>({ requests: [], failed: false });

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      getOlderRequests(contactId)
        .then((requests) => { if (!cancelled) setState({ requests, failed: false }); })
        .catch(() => { if (!cancelled) setState({ requests: [], failed: true }); });
    };
    setState({ requests: [], failed: false });
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [contactId]);

  return state;
}

import { useEffect, useState } from 'react';
import { getRequestDocuments, type RequestDocument } from '@/services/app-api/requestDocuments';

/** The links last an hour, so an open page gets new ones before then. */
const REFRESH_MS = 50 * 60 * 1000;

export function useRequestDocuments(recordId: string): { documents: RequestDocument[]; failed: boolean } {
  const [state, setState] = useState<{ documents: RequestDocument[]; failed: boolean }>({ documents: [], failed: false });

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      getRequestDocuments(recordId)
        .then((documents) => { if (!cancelled) setState({ documents, failed: false }); })
        .catch(() => { if (!cancelled) setState({ documents: [], failed: true }); });
    };
    setState({ documents: [], failed: false });
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [recordId]);

  return state;
}

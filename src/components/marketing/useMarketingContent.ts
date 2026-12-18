import { useEffect, useState } from 'react';
import { marketingAppApi } from '@/services/app-api';
import type { ContentItem, MarketingFact } from '@/services/app-api/marketing';
import { STARTER_CONTENT, STARTER_FACTS } from './contentPlan';

export interface MarketingContentState {
  /** false until the content and facts tables exist; the pages then show the GMG starter plan. */
  ready: boolean;
  items: ContentItem[];
  facts: MarketingFact[];
  error: string | null;
  loading: boolean;
  retry: () => void;
}

/** Content and facts for the Marketing pages. Falls back to the starter plan (read-only) while the tables don't exist. */
export function useMarketingContent(): MarketingContentState {
  const [state, setState] = useState<Omit<MarketingContentState, 'retry'>>({ ready: false, items: [], facts: [], error: null, loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((current) => ({ ...current, loading: true, error: null }));
    Promise.all([marketingAppApi.listContentItems(), marketingAppApi.listMarketingFacts()])
      .then(([content, facts]) => {
        if (cancelled) return;
        setState({
          ready: content.ready && facts.ready,
          items: content.ready ? content.rows : STARTER_CONTENT,
          facts: facts.ready ? facts.rows : STARTER_FACTS,
          error: null,
          loading: false,
        });
      })
      .catch(() => { if (!cancelled) setState({ ready: false, items: [], facts: [], error: 'Content could not load. Try again in a moment.', loading: false }); });
    return () => { cancelled = true; };
  }, [attempt]);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
}

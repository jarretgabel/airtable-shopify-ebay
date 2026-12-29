import { useEffect, useState } from 'react';
import { saveOff } from '@/components/crm/formParts';
import { marketingAppApi } from '@/services/app-api';
import type { ContentInput, ContentItem, FactInput, MarketingFact } from '@/services/app-api/marketing';
import { STARTER_CONTENT, STARTER_FACTS } from './contentPlan';
import { changedFields } from './drafts';

interface Loaded {
  /** false until the content and facts tables exist; the pages then show the GMG starter plan. */
  ready: boolean;
  items: ContentItem[];
  facts: MarketingFact[];
  error: string | null;
  loading: boolean;
}

export interface MarketingContentState extends Loaded {
  retry: () => void;
  /** Why nothing can be saved right now. */
  off: string | undefined;
  /** Saves over the given article or fact, or adds a new one. */
  saveItem: (input: ContentInput, before?: ContentItem) => Promise<ContentItem>;
  saveFact: (input: FactInput, before?: MarketingFact) => Promise<MarketingFact>;
}

/** Keeps a saved row where it was, so the list doesn't jump; a new one goes last. */
function replaceRow<T extends { id: string }>(rows: T[], saved: T): T[] {
  return rows.some((row) => row.id === saved.id) ? rows.map((row) => (row.id === saved.id ? saved : row)) : [...rows, saved];
}

async function sendItem(input: ContentInput, before?: ContentItem): Promise<ContentItem> {
  if (!before) return marketingAppApi.addContentItem(input);
  const changes = changedFields<ContentInput>(before, input);
  return Object.keys(changes).length ? marketingAppApi.updateContentItem(before.id, changes) : before;
}

async function sendFact(input: FactInput, before?: MarketingFact): Promise<MarketingFact> {
  if (!before) return marketingAppApi.addMarketingFact({ topic: input.topic, question: input.question, answer: input.answer });
  const changes = changedFields<FactInput>(before, input);
  return Object.keys(changes).length ? marketingAppApi.updateMarketingFact(before.id, changes) : before;
}

/** Content and facts for the Marketing pages, and their saves. Falls back to the starter plan (read-only) while the tables don't exist. */
export function useMarketingContent(): MarketingContentState {
  const [state, setState] = useState<Loaded>({ ready: false, items: [], facts: [], error: null, loading: true });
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

  const saveItem = async (input: ContentInput, before?: ContentItem) => {
    const item = await sendItem(input, before);
    setState((current) => ({ ...current, items: replaceRow(current.items, item) }));
    return item;
  };
  const saveFact = async (input: FactInput, before?: MarketingFact) => {
    const fact = await sendFact(input, before);
    setState((current) => ({ ...current, facts: replaceRow(current.facts, fact) }));
    return fact;
  };

  const off = state.error ? 'Saving is off because the content plan did not load.' : saveOff(!state.loading, state.ready, 'marketing');
  return { ...state, off, retry: () => setAttempt((n) => n + 1), saveItem, saveFact };
}

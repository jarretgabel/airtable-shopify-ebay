import { useEffect, useMemo, useState } from 'react';
import type { IncludedItemKey } from '@shared/includedItems';
import type { AirtableRecord } from '@/types/airtable';

export interface FeatureSearchCriteria {
  keywords: string;
  includes: IncludedItemKey[];
}

export interface FeatureSearchState {
  /** True while a keyword or "comes with" filter is set; callers then show `records` instead of their loaded rows. */
  active: boolean;
  records: AirtableRecord[] | null;
  loading: boolean;
  error: string | null;
}

const DEBOUNCE_MS = 350;

/** Runs `load` on the server whenever the criteria change (debounced), dropping stale responses. */
export function useFeatureSearchRecords(
  criteria: FeatureSearchCriteria,
  load: (criteria: FeatureSearchCriteria) => Promise<AirtableRecord[]>,
): FeatureSearchState {
  const keywords = criteria.keywords.trim();
  const includesKey = criteria.includes.join(',');
  const active = keywords.length > 0 || includesKey.length > 0;
  const [records, setRecords] = useState<AirtableRecord[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) {
      setRecords(null);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      const includes = includesKey ? (includesKey.split(',') as IncludedItemKey[]) : [];
      load({ keywords, includes })
        .then((next) => {
          if (!cancelled) setRecords(next);
        })
        .catch((loadError: unknown) => {
          if (cancelled) return;
          setRecords([]);
          setError(loadError instanceof Error ? loadError.message : 'Unable to search items.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // `load` is read when the criteria change; callers pass a new function each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, keywords, includesKey]);

  return useMemo(() => ({ active, records, loading, error }), [active, records, loading, error]);
}

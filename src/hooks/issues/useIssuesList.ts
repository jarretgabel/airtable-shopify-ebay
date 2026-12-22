import { useCallback, useEffect, useState } from 'react';
import { issuesAppApi } from '@/services/app-api';
import type { IssueListResponse } from '@/services/app-api/issues';

export type IssueScope = 'all' | 'assigned' | 'submitted';

export interface IssueFiltersState {
  status: string;
  setStatus: (value: string) => void;
  kind: string;
  setKind: (value: string) => void;
  site: string;
  setSite: (value: string) => void;
  scope: IssueScope;
  setScope: (value: IssueScope) => void;
  search: string;
  setSearch: (value: string) => void;
}

/** Issue list filters, debounced search, and the reloadable fetch behind them. */
export function useIssuesList() {
  const [data, setData] = useState<IssueListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('open_all');
  const [kind, setKind] = useState('');
  const [site, setSite] = useState('');
  const [scope, setScope] = useState<IssueScope>('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    try {
      setData(await issuesAppApi.listIssues({
        status: status === 'all' ? '' : status,
        kind,
        site,
        q: query,
        assignee: scope === 'assigned' ? 'me' : '',
        submitter: scope === 'submitted' ? 'me' : '',
      }));
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load issues.');
    }
  }, [status, kind, site, query, scope]);

  useEffect(() => { void load(); }, [load]);

  const filters: IssueFiltersState = { status, setStatus, kind, setKind, site, setSite, scope, setScope, search, setSearch };

  return { data, error, filters, load };
}

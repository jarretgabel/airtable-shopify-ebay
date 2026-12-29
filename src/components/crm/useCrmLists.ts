import { useEffect, useState } from 'react';
import { crmAppApi } from '@/services/app-api';
import type { CrmOption } from '@/services/app-api/crm';
import { settingsLists, type ListKind } from './crmSettings';

/** The lists from CRM settings for a form's pickers. The built-in ones show while they load, or if they can't. */
export function useCrmLists(): Record<ListKind, string[]> {
  const [options, setOptions] = useState<CrmOption[]>([]);
  useEffect(() => {
    let cancelled = false;
    crmAppApi.listCrmOptions().then(({ rows }) => { if (!cancelled) setOptions(rows); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);
  return Object.fromEntries(settingsLists(options).map((list) => [list.kind, list.values])) as Record<ListKind, string[]>;
}

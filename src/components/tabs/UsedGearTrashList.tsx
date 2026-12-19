import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { UsedGearTrashSection, type UsedGearTrashSortMode } from '@/components/tabs/airtable/UsedGearTrashSection';
import { buildQuoteRequestPath } from '@/services/usedGearOperationalRouting';

const WORKFLOW_TRASH_SEARCH_PARAM = 'workflowTrashSearch';
const WORKFLOW_TRASH_SORT_PARAM = 'workflowTrashSort';

/** The Trash list, shown as the Trash view of Quote Requests (#30), with search and sort kept in the URL. */
export function UsedGearTrashList() {
  const location = useLocation();
  const navigate = useNavigate();
  const workflowTrashSearch = useMemo(() => new URLSearchParams(location.search).get(WORKFLOW_TRASH_SEARCH_PARAM) ?? '', [location.search]);
  const workflowTrashSort = useMemo(() => {
    const value = new URLSearchParams(location.search).get(WORKFLOW_TRASH_SORT_PARAM);
    return value === 'newest' || value === 'oldest' || value === 'arrival-date' || value === 'make-model'
      ? value as UsedGearTrashSortMode
      : 'newest';
  }, [location.search]);

  const updateRouteState = (update: (params: URLSearchParams) => void) => {
    const nextParams = new URLSearchParams(location.search);
    update(nextParams);

    const nextSearch = nextParams.toString();
    navigate({
      pathname: location.pathname,
      search: nextSearch ? `?${nextSearch}` : '',
      hash: '#used-gear-trash',
    }, { replace: true });
  };

  return (
    <UsedGearTrashSection
      showSectionIntro={false}
      onOpenReviewRecord={(recordId) => navigate(buildQuoteRequestPath(recordId))}
      searchTerm={workflowTrashSearch}
      onSearchTermChange={(value) => updateRouteState((params) => {
        if (value.trim()) {
          params.set(WORKFLOW_TRASH_SEARCH_PARAM, value);
        } else {
          params.delete(WORKFLOW_TRASH_SEARCH_PARAM);
        }
      })}
      sortMode={workflowTrashSort}
      onSortModeChange={(value) => updateRouteState((params) => {
        if (value === 'newest') {
          params.delete(WORKFLOW_TRASH_SORT_PARAM);
        } else {
          params.set(WORKFLOW_TRASH_SORT_PARAM, value);
        }
      })}
    />
  );
}
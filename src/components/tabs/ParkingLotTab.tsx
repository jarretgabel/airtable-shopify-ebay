import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SecondaryActionButton } from '@/components/app/SecondaryActionButton';
import { WorkflowQueuePageTemplate } from '@/components/app/WorkflowQueuePageTemplate';
import { UsedGearParkingLotSection } from '@/components/tabs/airtable/UsedGearParkingLotSection';
import { buildUsedGearManualIntakePath } from '@/services/usedGearOperationalRouting';

interface ParkingLotTabProps {
  currentUserName: string;
  /** Opens the manual entry form for gear bought outside the quote form. */
  onCreateIntakeItem?: () => void;
  /** Opens the raw quote form feed; omitted when the user cannot open it. */
  onOpenFormFeed?: () => void;
}

const WORKFLOW_PARKING_LOT_SEARCH_PARAM = 'workflowParkingLotSearch';
const WORKFLOW_PARKING_LOT_SORT_PARAM = 'workflowParkingLotSort';
const WORKFLOW_PARKING_LOT_SOURCE_PARAM = 'workflowParkingLotSource';

export function ParkingLotTab({ currentUserName, onCreateIntakeItem, onOpenFormFeed }: ParkingLotTabProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const workflowParkingLotSearch = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get(WORKFLOW_PARKING_LOT_SEARCH_PARAM) ?? '';
  }, [location.search]);
  const workflowParkingLotSort = useMemo(() => {
    const value = new URLSearchParams(location.search).get(WORKFLOW_PARKING_LOT_SORT_PARAM);
    return value === 'newest' || value === 'oldest' || value === 'arrival-date' || value === 'make-model' ? value : 'newest';
  }, [location.search]);
  const workflowParkingLotSource = useMemo(() => {
    const value = new URLSearchParams(location.search).get(WORKFLOW_PARKING_LOT_SOURCE_PARAM);
    return value === 'JotForm' || value === 'Manual Entry' ? value : 'all';
  }, [location.search]);

  const updateIntakeRouteState = (update: (params: URLSearchParams) => void, hash: string) => {
    const nextParams = new URLSearchParams(location.search);
    update(nextParams);

    const nextSearch = nextParams.toString();
    navigate({ pathname: location.pathname, search: nextSearch ? `?${nextSearch}` : '', hash }, { replace: true });
  };

  const updateQueueSearch = (paramName: string, value: string, hash: string) => {
    updateIntakeRouteState((params) => {
      if (value.trim().length === 0) {
        params.delete(paramName);
      } else {
        params.set(paramName, value);
      }
    }, hash);
  };

  return (
    <WorkflowQueuePageTemplate
      eyebrow="Intake"
      title="Parking Lot"
      actions={onCreateIntakeItem || onOpenFormFeed ? (
        <div className="flex flex-wrap items-center gap-2">
          {onCreateIntakeItem ? <SecondaryActionButton onClick={onCreateIntakeItem}>Create Intake Item</SecondaryActionButton> : null}
          {onOpenFormFeed ? <SecondaryActionButton onClick={onOpenFormFeed}>Raw Form Feed</SecondaryActionButton> : null}
        </div>
      ) : undefined}
    >
      <UsedGearParkingLotSection
        currentUserName={currentUserName}
        showSectionIntro={false}
        // A pickup set opens on its first item, whose Pricing section covers the whole set (#30).
        onOpenGroupReview={(group) => group.records[0] && navigate(buildUsedGearManualIntakePath(group.records[0].id))}
        onOpenReviewRecord={(record) => navigate(buildUsedGearManualIntakePath(record.id))}
        searchTerm={workflowParkingLotSearch}
        onSearchTermChange={(value) => updateQueueSearch(WORKFLOW_PARKING_LOT_SEARCH_PARAM, value, '#used-gear-parking-lot')}
        sortMode={workflowParkingLotSort}
        onSortModeChange={(value) => updateIntakeRouteState((params) => {
          if (value === 'newest') {
            params.delete(WORKFLOW_PARKING_LOT_SORT_PARAM);
          } else {
            params.set(WORKFLOW_PARKING_LOT_SORT_PARAM, value);
          }
        }, '#used-gear-parking-lot')}
        sourceFilter={workflowParkingLotSource}
        onSourceFilterChange={(value) => updateIntakeRouteState((params) => {
          if (value === 'all') {
            params.delete(WORKFLOW_PARKING_LOT_SOURCE_PARAM);
          } else {
            params.set(WORKFLOW_PARKING_LOT_SOURCE_PARAM, value);
          }
        }, '#used-gear-parking-lot')}
      />
    </WorkflowQueuePageTemplate>
  );
}
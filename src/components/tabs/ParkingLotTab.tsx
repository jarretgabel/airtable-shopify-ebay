import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SecondaryActionButton } from '@/components/app/SecondaryActionButton';
import { WorkflowQueuePageTemplate } from '@/components/app/WorkflowQueuePageTemplate';
import { UsedGearParkingLotSection, type IntakeQueueStage } from '@/components/tabs/records/UsedGearParkingLotSection';
import { buildQuoteRequestPath, buildUsedGearManualIntakePath } from '@/services/usedGearOperationalRouting';
import { MANUAL_ENTRY_SOURCE, QUOTE_FORM_SOURCES } from '@contracts/workflowSource';

const WORKFLOW_PARKING_LOT_SEARCH_PARAM = 'workflowParkingLotSearch';
const WORKFLOW_PARKING_LOT_SORT_PARAM = 'workflowParkingLotSort';
const WORKFLOW_PARKING_LOT_SOURCE_PARAM = 'workflowParkingLotSource';

interface IntakeQueueListProps {
  currentUserName: string;
  stage: IntakeQueueStage;
}

/** The intake list with its search, sort and source filter kept in the URL. Each item opens on its intake form (#30). */
export function IntakeQueueList({ currentUserName, stage }: IntakeQueueListProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const searchTerm = params.get(WORKFLOW_PARKING_LOT_SEARCH_PARAM) ?? '';
  const sortValue = params.get(WORKFLOW_PARKING_LOT_SORT_PARAM);
  const sortMode = sortValue === 'oldest' || sortValue === 'arrival-date' || sortValue === 'make-model' ? sortValue : 'newest';
  const sourceValue = params.get(WORKFLOW_PARKING_LOT_SOURCE_PARAM);
  const sourceFilter = sourceValue && [...QUOTE_FORM_SOURCES, MANUAL_ENTRY_SOURCE].includes(sourceValue) ? sourceValue : 'all';
  // Open items under the list they came from, so Back returns there.
  const itemPath = stage === 'pending-review' ? buildQuoteRequestPath : buildUsedGearManualIntakePath;

  /** Sets a URL param, dropping it when it is back to its default. */
  const setParam = (name: string, value: string, defaultValue: string) => {
    const nextParams = new URLSearchParams(location.search);
    if (value.trim().length === 0 || value === defaultValue) {
      nextParams.delete(name);
    } else {
      nextParams.set(name, value);
    }
    const nextSearch = nextParams.toString();
    navigate({ pathname: location.pathname, search: nextSearch ? `?${nextSearch}` : '', hash: '#used-gear-parking-lot' }, { replace: true });
  };

  return (
    <UsedGearParkingLotSection
      currentUserName={currentUserName}
      stage={stage}
      showSectionIntro={false}
      // A pickup set opens on its first item, whose Pricing section covers the whole set.
      onOpenGroupReview={(group) => group.records[0] && navigate(itemPath(group.records[0].id))}
      onOpenReviewRecord={(record) => navigate(itemPath(record.id))}
      searchTerm={searchTerm}
      onSearchTermChange={(value) => setParam(WORKFLOW_PARKING_LOT_SEARCH_PARAM, value, '')}
      sortMode={sortMode}
      onSortModeChange={(value) => setParam(WORKFLOW_PARKING_LOT_SORT_PARAM, value, 'newest')}
      sourceFilter={sourceFilter}
      onSourceFilterChange={(value) => setParam(WORKFLOW_PARKING_LOT_SOURCE_PARAM, value, 'all')}
    />
  );
}

interface ParkingLotTabProps {
  currentUserName: string;
  /** Opens the manual entry form for gear bought outside the quote form. */
  onCreateIntakeItem?: () => void;
}

/** Accepted gear awaiting delivery, SKU or a missing item (#30). Quote Requests holds items still under review. */
export function ParkingLotTab({ currentUserName, onCreateIntakeItem }: ParkingLotTabProps) {
  return (
    <WorkflowQueuePageTemplate
      eyebrow="Intake"
      title="Parking Lot"
      actions={onCreateIntakeItem ? <SecondaryActionButton onClick={onCreateIntakeItem}>Create Intake Item</SecondaryActionButton> : undefined}
    >
      <IntakeQueueList currentUserName={currentUserName} stage="accepted" />
    </WorkflowQueuePageTemplate>
  );
}

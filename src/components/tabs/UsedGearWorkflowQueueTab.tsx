import { useCallback, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import type { ListGridView } from '@/components/app/ListGridViewToggle';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { WorkflowGridPanel, WorkflowGridToolbar } from '@/components/tabs/airtable/WorkflowGridPanel';
import { useConfirmationDialog } from '@/hooks/useConfirmationDialog';
import { useUnsavedChangesPrompt } from '@/hooks/useUnsavedChangesPrompt';
import { useWorkflowHubGrid } from '@/hooks/useWorkflowHubGrid';
import { PHOTOGRAPHY_GRID_CONFIG, TESTING_GRID_CONFIG, WORKFLOW_HUB_GRID_CONFIG, type WorkflowGridConfig } from '@/services/workflowGridConfig';
import type { AirtableRecord } from '@/types/airtable';
import {
  UsedGearWorkflowProgressSection,
  type UsedGearWorkflowProgressQueueMode,
  type UsedGearWorkflowProgressSortMode,
} from '@/components/tabs/airtable/UsedGearWorkflowProgressSection';

export interface UsedGearWorkflowQueueTabProps {
  queueMode: Exclude<UsedGearWorkflowProgressQueueMode, 'all'>;
  currentUserName: string;
  onOpenManualIntake: (recordId: string) => void;
  onOpenTestingForm: (recordId: string) => void;
  onOpenPhotosForm: (recordId: string) => void;
  onOpenOperationalRecord: (recordId: string) => void;
  onOpenListingsRecord: (recordId: string) => void;
}

interface QueueTabConfig {
  eyebrow: string;
  title: string;
  searchParamName: string;
  sortParamName: string;
  sectionId: string;
  hash: string;
  /** The queue's grid (#46): the URL parameter that turns it on and its fields. */
  grid: { viewParamName: string; config: WorkflowGridConfig } | null;
}

const SORT_MODES: UsedGearWorkflowProgressSortMode[] = ['group-label', 'newest', 'oldest'];

function getQueueTabConfig(queueMode: Exclude<UsedGearWorkflowProgressQueueMode, 'all'>): QueueTabConfig {
  if (queueMode === 'testing') {
    return {
      eyebrow: 'Processing',
      title: 'Testing',
      searchParamName: 'workflowTestingQueueSearch',
      sortParamName: 'workflowTestingQueueSort',
      sectionId: 'used-gear-testing-queue',
      hash: '#used-gear-testing-queue',
      grid: { viewParamName: 'workflowTestingQueueView', config: TESTING_GRID_CONFIG },
    };
  }

  if (queueMode === 'photography') {
    return {
      eyebrow: 'Processing',
      title: 'Photography',
      searchParamName: 'workflowPhotographyQueueSearch',
      sortParamName: 'workflowPhotographyQueueSort',
      sectionId: 'used-gear-photography-queue',
      hash: '#used-gear-photography-queue',
      grid: { viewParamName: 'workflowPhotographyQueueView', config: PHOTOGRAPHY_GRID_CONFIG },
    };
  }

  return {
    eyebrow: 'Processing',
    title: 'Testing',
    searchParamName: 'workflowTestingQueueSearch',
    sortParamName: 'workflowTestingQueueSort',
    sectionId: 'used-gear-testing-queue',
    hash: '#used-gear-testing-queue',
    grid: null,
  };
}

function parseSortMode(search: string, paramName: string): UsedGearWorkflowProgressSortMode {
  const rawValue = new URLSearchParams(search).get(paramName)?.trim() ?? '';
  return SORT_MODES.includes(rawValue as UsedGearWorkflowProgressSortMode)
    ? rawValue as UsedGearWorkflowProgressSortMode
    : 'newest';
}

export function UsedGearWorkflowQueueTab({
  queueMode,
  currentUserName,
  onOpenManualIntake,
  onOpenTestingForm,
  onOpenPhotosForm,
  onOpenOperationalRecord,
  onOpenListingsRecord,
}: UsedGearWorkflowQueueTabProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const config = getQueueTabConfig(queueMode);

  const searchTerm = useMemo(() => new URLSearchParams(location.search).get(config.searchParamName) ?? '', [config.searchParamName, location.search]);
  const sortMode = useMemo(() => parseSortMode(location.search, config.sortParamName), [config.sortParamName, location.search]);
  const view: ListGridView = config.grid && new URLSearchParams(location.search).get(config.grid.viewParamName) === 'grid' ? 'grid' : 'list';
  // Rows saved from the grid replace the loaded copy until the queue refreshes.
  const [savedRecords, setSavedRecords] = useState<Record<string, AirtableRecord>>({});
  const handleRecordsSaved = useCallback((saved: AirtableRecord[]) => {
    setSavedRecords((current) => ({ ...current, ...Object.fromEntries(saved.map((record) => [record.id, record])) }));
  }, []);
  // Hooks can't be conditional, so a queue without a grid gets an idle Workflow Hub config that never loads.
  const grid = useWorkflowHubGrid(view === 'grid', handleRecordsSaved, config.grid?.config ?? WORKFLOW_HUB_GRID_CONFIG);
  const { requestConfirmation, confirmationModal } = useConfirmationDialog();
  useUnsavedChangesPrompt({ when: grid.dirtyCellCount > 0, requestConfirmation, allowSamePath: true });

  const updateRouteState = (update: (params: URLSearchParams) => void) => {
    const nextParams = new URLSearchParams(location.search);
    update(nextParams);

    const nextSearch = nextParams.toString();
    navigate({
      pathname: location.pathname,
      search: nextSearch ? `?${nextSearch}` : '',
      hash: config.hash,
    }, { replace: true });
  };

  const handleViewChange = (value: ListGridView) => updateRouteState((params) => {
    if (!config.grid) return;
    if (value === 'list') params.delete(config.grid.viewParamName);
    else params.set(config.grid.viewParamName, value);
  });

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow={config.eyebrow}
        title={config.title}
      />

      <UsedGearWorkflowProgressSection
        currentUserName={currentUserName}
        showSectionIntro={false}
        onOpenManualIntake={onOpenManualIntake}
        onOpenTestingForm={onOpenTestingForm}
        onOpenPhotosForm={onOpenPhotosForm}
        onOpenOperationalRecord={onOpenOperationalRecord}
        onOpenListingsRecord={onOpenListingsRecord}
        queueMode={queueMode}
        sectionId={config.sectionId}
        searchTerm={searchTerm}
        onSearchTermChange={(value) => updateRouteState((params) => {
          if (value.trim()) {
            params.set(config.searchParamName, value);
          } else {
            params.delete(config.searchParamName);
          }
        })}
        extraFields={config.grid?.config.fieldNames}
        savedRecords={savedRecords}
        toolbarActions={config.grid ? <WorkflowGridToolbar grid={grid} view={view} onViewChange={handleViewChange} /> : undefined}
        renderPage={view === 'grid'
          ? (pageRecords, visibleRecords) => <WorkflowGridPanel grid={grid} pageRecords={pageRecords} visibleRecords={visibleRecords} />
          : undefined}
        sortMode={sortMode}
        onSortModeChange={(value) => updateRouteState((params) => {
          if (value === 'newest') {
            params.delete(config.sortParamName);
          } else {
            params.set(config.sortParamName, value);
          }
        })}
      />
      {confirmationModal}
    </AppPageLayout>
  );
}
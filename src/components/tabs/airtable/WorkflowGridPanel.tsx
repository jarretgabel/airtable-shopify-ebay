import { ListGridViewToggle, type ListGridView } from '@/components/app/ListGridViewToggle';
import { WorkflowHubGridColumnPicker } from '@/components/tabs/airtable/WorkflowHubGridColumnPicker';
import { WorkflowHubGridFillBar } from '@/components/tabs/airtable/WorkflowHubGridFillBar';
import { WorkflowHubGridSaveBar, WorkflowHubGridSection } from '@/components/tabs/airtable/WorkflowHubGridSection';
import type { WorkflowGrid } from '@/hooks/useWorkflowHubGrid';
import type { AirtableRecord } from '@/types/airtable';

interface WorkflowGridToolbarProps {
  grid: WorkflowGrid;
  view: ListGridView;
  onViewChange: (view: ListGridView) => void;
}

/** Column picker (in grid view) and the List | Grid switch; both lock while there are unsaved edits. */
export function WorkflowGridToolbar({ grid, view, onViewChange }: WorkflowGridToolbarProps) {
  const dirty = grid.dirtyCellCount > 0;
  return (
    <>
      {view === 'grid' && grid.allColumns.length > 0 ? (
        <WorkflowHubGridColumnPicker available={grid.allColumns} visible={grid.columns} disabled={dirty} onChange={grid.chooseColumns} />
      ) : null}
      <ListGridViewToggle value={view} onChange={onViewChange} disabled={dirty} />
    </>
  );
}

interface WorkflowGridPanelProps {
  grid: WorkflowGrid;
  /** The rows on this page of the list. */
  pageRecords: AirtableRecord[];
  /** Every row the search and filters show; fill-down only touches selected rows among these. */
  visibleRecords: AirtableRecord[];
}

/** Save bar, fill bar and the editable table for one page of rows. */
export function WorkflowGridPanel({ grid, pageRecords, visibleRecords }: WorkflowGridPanelProps) {
  const selectedVisibleCount = visibleRecords.filter((record) => grid.selectedIds.has(record.id)).length;
  return (
    <>
      <WorkflowHubGridSaveBar
        dirtyCellCount={grid.dirtyCellCount}
        dirtyRowCount={Object.keys(grid.drafts).length}
        saving={grid.saving}
        saveMessage={grid.saveMessage}
        onSave={() => { void grid.saveAll(); }}
        onDiscard={grid.discard}
      />
      <WorkflowHubGridFillBar
        columns={grid.columns}
        selectedCount={selectedVisibleCount}
        hiddenSelectedCount={grid.selectedIds.size - selectedVisibleCount}
        disabled={grid.saving}
        onFill={(column, value) => grid.fill(column, value, visibleRecords)}
        onClearSelection={() => grid.setRowsSelected([...grid.selectedIds], false)}
      />
      <WorkflowHubGridSection
        records={pageRecords}
        columns={grid.columns}
        loading={grid.loading}
        metadataError={grid.metadataError}
        drafts={grid.drafts}
        rowErrors={grid.rowErrors}
        saving={grid.saving}
        pasteMessage={grid.pasteMessage}
        selectedIds={grid.selectedIds}
        onRowsSelected={grid.setRowsSelected}
        onCellChange={grid.setCell}
        onPasteBlock={grid.paste}
      />
    </>
  );
}

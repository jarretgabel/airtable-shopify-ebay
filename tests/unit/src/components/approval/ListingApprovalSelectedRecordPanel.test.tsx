import { render as baseRender, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ListingApprovalSelectedRecordPanel } from '@/components/approval/ListingApprovalSelectedRecordPanel';
import type { ListingApprovalWorkflowSummaryData } from '@/components/approval/ListingApprovalWorkflowSummary';
import type { ListingRecord } from '@/types/records';

vi.mock('@/components/approval/ListingApprovalSelectedRecordView', () => ({
  ListingApprovalSelectedRecordView: ({ workflowSummary, editor, alerts, actions }: { workflowSummary: ReactNode; editor: ReactNode; alerts: ReactNode; actions: ReactNode }) => (
    <div>
      <div>Selected Record View</div>
      {workflowSummary}
      {editor}
      {alerts}
      {actions}
    </div>
  ),
}));

vi.mock('@/components/approval/ListingApprovalWorkflowSummary', () => ({
  ListingApprovalWorkflowSummary: () => <div>Workflow Summary</div>,
}));

vi.mock('@/components/approval/ListingApprovalRecordAlerts', () => ({
  ListingApprovalRecordAlerts: () => <div>Alerts</div>,
}));

vi.mock('@/components/approval/ListingApprovalRecordActions', () => ({
  ListingApprovalRecordActions: () => <div>Actions</div>,
}));

function buildSelectedRecord(workflowStatus = 'Awaiting Pre-Listing Review'): ListingRecord {
  return {
    id: 'rec-listing-1',
    createdTime: '2026-05-15T00:00:00.000Z',
    fields: {
      Title: 'McIntosh MA6900',
      'Workflow Status': workflowStatus,
    },
  };
}

function buildWorkflowSummary(workflowStatus: string): ListingApprovalWorkflowSummaryData {
  return {
    workflowStatus,
    workflowNextTeam: 'Listing',
    resolvedPrice: '3499.99',
    preListingReviewedBy: '',
    timeline: [],
  };
}

// The listing page's Workflow Status control navigates, so it needs a router.
const render = (ui: ReactElement) => baseRender(ui, { wrapper: MemoryRouter });

vi.mock('@/components/approval/ListingApprovalCombinedSections', () => ({
  ListingApprovalCombinedSections: () => <div>Combined Sections</div>,
}));

describe('ListingApprovalSelectedRecordPanel', () => {
  it('renders the listing view for listing-phase workflow records and suppresses alerts while loading', async () => {
    render(
      <ListingApprovalSelectedRecordPanel
        selectedRecord={buildSelectedRecord()}
        titleFieldName="Title"
        eyebrowLabel="Combined Listing Editor"
        isApproved={false}
        saving={false}
        error={null}
        onBackToList={vi.fn()}
        errorSurfaceClass="rounded"
        isCombinedApproval
        workflowSummary={buildWorkflowSummary('Awaiting Pre-Listing Review')}
        workflowDetails={<div>Workflow Lifecycle Panel</div>}
        selectedRecordViewProps={{ combinedSectionsProps: {}, payloadPanelProps: {}, approvalFormFieldsProps: {} } as never}
        selectedRecordStatusProps={{ alertsProps: {}, actionsProps: {} } as never}
      />,
    );

    expect(screen.getByRole('heading', { name: 'McIntosh MA6900' })).toBeInTheDocument();
    expect(screen.getByText('Selected Record View')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Loading record editor...')).toBeInTheDocument();
      expect(screen.queryByText('Alerts')).not.toBeInTheDocument();
      expect(screen.queryByText('Actions')).not.toBeInTheDocument();
    });
  });

  it('keeps non-listing workflow records on the not-ready surface', () => {
    render(
      <ListingApprovalSelectedRecordPanel
        selectedRecord={buildSelectedRecord('Testing In Progress')}
        titleFieldName="Title"
        eyebrowLabel="Shopify Listing Editor"
        isApproved={false}
        saving={false}
        error={null}
        onBackToList={vi.fn()}
        errorSurfaceClass="rounded"
        isCombinedApproval={false}
        workflowSummary={null}
        workflowDetails={null}
        selectedRecordViewProps={{ combinedSectionsProps: {}, payloadPanelProps: {}, approvalFormFieldsProps: {} } as never}
        selectedRecordStatusProps={{ alertsProps: {}, actionsProps: {} } as never}
      />,
    );

    expect(screen.getByText('Not Ready for Listings')).toBeInTheDocument();
  });

  it('keeps detail view visible while workflow status is temporarily unknown', () => {
    render(
      <ListingApprovalSelectedRecordPanel
        selectedRecord={buildSelectedRecord('')}
        titleFieldName="Title"
        eyebrowLabel="Combined Listing Editor"
        isApproved={false}
        saving={false}
        error={null}
        onBackToList={vi.fn()}
        errorSurfaceClass="rounded"
        isCombinedApproval
        workflowSummary={null}
        workflowDetails={null}
        selectedRecordViewProps={{ combinedSectionsProps: {}, payloadPanelProps: {}, approvalFormFieldsProps: {} } as never}
        selectedRecordStatusProps={{ alertsProps: {}, actionsProps: {} } as never}
      />,
    );

    expect(screen.queryByText('Not Ready for Listings')).not.toBeInTheDocument();
    expect(screen.getByText('Selected Record View')).toBeInTheDocument();
  });

  // Last: loading the lazy editor here would hide the loading state the first test checks.
  it('shows Workflow Status between the timeline and the editor', async () => {
    render(
      <ListingApprovalSelectedRecordPanel
        selectedRecord={buildSelectedRecord()}
        titleFieldName="Title"
        isApproved={false}
        saving={false}
        error={null}
        onBackToList={vi.fn()}
        errorSurfaceClass="rounded"
        isCombinedApproval
        workflowSummary={buildWorkflowSummary('Awaiting Pre-Listing Review')}
        workflowDetails={null}
        selectedRecordViewProps={{ combinedSectionsProps: {}, payloadPanelProps: {}, approvalFormFieldsProps: {} } as never}
        selectedRecordStatusProps={{ alertsProps: {}, actionsProps: {} } as never}
      />,
    );

    const editor = await screen.findByText('Combined Sections');
    const timeline = await screen.findByText('Workflow Summary');
    const status = screen.getByLabelText('Workflow Status');
    expect(timeline.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(status.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

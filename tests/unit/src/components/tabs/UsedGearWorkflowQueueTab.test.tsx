import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { UsedGearWorkflowQueueTab } from '@/components/tabs/UsedGearWorkflowQueueTab';

vi.mock('@/components/tabs/airtable/UsedGearWorkflowProgressSection', () => ({
  UsedGearWorkflowProgressSection: ({
    queueMode,
    searchTerm,
    sortMode,
    toolbarActions,
    renderPage,
    extraFields,
  }: {
    queueMode: string;
    searchTerm?: string;
    sortMode?: string;
    toolbarActions?: unknown;
    renderPage?: unknown;
    extraFields?: readonly string[];
  }) => (
    <div
      data-testid="progress-section"
      data-queue-mode={queueMode}
      data-search-term={searchTerm ?? ''}
      data-sort-mode={sortMode ?? ''}
      data-has-view-toggle={toolbarActions ? 'yes' : 'no'}
      data-grid={renderPage ? 'yes' : 'no'}
      data-extra-fields={(extraFields ?? []).length}
    />
  ),
}));

vi.mock('@/hooks/useUnsavedChangesPrompt', () => ({ useUnsavedChangesPrompt: vi.fn() }));

vi.mock('@/services/inventoryDirectory', async () => ({
  ...(await vi.importActual<typeof import('@/services/inventoryDirectory')>('@/services/inventoryDirectory')),
  loadInventoryFieldMetadata: vi.fn(async () => []),
}));

function renderQueueTab(initialEntry: string, queueMode: 'testing' | 'photography') {
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <UsedGearWorkflowQueueTab
        queueMode={queueMode}
        currentUserName="Taylor Reviewer"
        onOpenManualIntake={vi.fn()}
        onOpenTestingForm={vi.fn()}
        onOpenPhotosForm={vi.fn()}
        onOpenOperationalRecord={vi.fn()}
        onOpenListingsRecord={vi.fn()}
      />
    </MemoryRouter>,
  );
}

describe('UsedGearWorkflowQueueTab', () => {
  it('renders the testing overview shell with post-intake holding guidance and URL-backed queue state', () => {
    renderQueueTab(
      '/workflow/testing?workflowTestingQueueSearch=tube&workflowTestingQueueSort=newest#used-gear-testing-queue',
      'testing',
    );

    expect(screen.getByRole('heading', { name: 'Testing' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /how to use this queue/i })).not.toBeInTheDocument();
  expect(screen.queryByText('Working Rules')).not.toBeInTheDocument();

    const progressSection = screen.getByTestId('progress-section');
    expect(progressSection).toHaveAttribute('data-queue-mode', 'testing');
    expect(progressSection).toHaveAttribute('data-search-term', 'tube');
    expect(progressSection).toHaveAttribute('data-sort-mode', 'newest');
  });

  it('renders the photography overview shell with dedicated guidance and URL-backed queue state', () => {
    renderQueueTab(
      '/workflow/photography?workflowPhotographyQueueSearch=hero&workflowPhotographyQueueSort=oldest#used-gear-photography-queue',
      'photography',
    );

    expect(screen.getByRole('heading', { name: 'Photography' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /how to use this queue/i })).not.toBeInTheDocument();

    const progressSection = screen.getByTestId('progress-section');
    expect(progressSection).toHaveAttribute('data-queue-mode', 'photography');
    expect(progressSection).toHaveAttribute('data-search-term', 'hero');
    expect(progressSection).toHaveAttribute('data-sort-mode', 'oldest');
  });

  it('turns on the Testing grid from its own URL parameter', () => {
    renderQueueTab('/testing-queue?workflowTestingQueueView=grid', 'testing');
    const section = screen.getByTestId('progress-section');
    expect(section).toHaveAttribute('data-has-view-toggle', 'yes');
    expect(section).toHaveAttribute('data-grid', 'yes');
    expect(Number(section.getAttribute('data-extra-fields'))).toBeGreaterThan(0);
  });

  it('gives Photography its own switch, and ignores the Testing grid parameter', () => {
    renderQueueTab('/photography-queue?workflowTestingQueueView=grid', 'photography');
    const section = screen.getByTestId('progress-section');
    expect(section).toHaveAttribute('data-has-view-toggle', 'yes');
    expect(section).toHaveAttribute('data-grid', 'no');
  });

  it('turns on the Photography grid from its own URL parameter', () => {
    renderQueueTab('/photography-queue?workflowPhotographyQueueView=grid', 'photography');
    const section = screen.getByTestId('progress-section');
    expect(section).toHaveAttribute('data-grid', 'yes');
    expect(section).toHaveAttribute('data-extra-fields', '9');
  });
});

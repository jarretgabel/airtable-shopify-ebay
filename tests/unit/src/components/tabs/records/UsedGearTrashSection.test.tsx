import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UsedGearTrashSection } from '@/components/tabs/records/UsedGearTrashSection';

const { loadTrashQueueMock } = vi.hoisted(() => ({
  loadTrashQueueMock: vi.fn(),
}));

vi.mock('@/services/usedGearQueue', async () => {
  const actual = await vi.importActual<typeof import('@/services/usedGearQueue')>('@/services/usedGearQueue');
  return {
    ...actual,
    loadTrashQueue: loadTrashQueueMock,
  };
});

describe('UsedGearTrashSection', () => {
  beforeEach(() => {
    loadTrashQueueMock.mockReset();
    window.history.replaceState({}, '', '/trash-review');
  });

  it('supports externally-controlled search state for shareable trash urls', async () => {
    const onSearchTermChange = vi.fn();

    loadTrashQueueMock.mockResolvedValue([
      {
        id: 'rec-trash',
        createdTime: '2026-05-07T00:00:00.000Z',
        fields: {
          SKU: 'TRASH-1',
          Make: 'Pioneer',
          Model: 'SX-750',
          'Workflow Status': 'Unqualified',
          'Trash Status': 'Active Trash',
        },
      },
    ]);

    render(
      <UsedGearTrashSection
        onOpenReviewRecord={vi.fn()}
        searchTerm="pioneer"
        onSearchTermChange={onSearchTermChange}
      />,
    );

    const input = await screen.findByRole('textbox', { name: 'Search workflow trash' });
    expect(input).toHaveValue('pioneer');

    fireEvent.change(input, { target: { value: 'luxman' } });

    expect(onSearchTermChange).toHaveBeenCalledWith('luxman');
  });

  it('shows header sort controls', async () => {
    loadTrashQueueMock.mockResolvedValue([
      {
        id: 'rec-trash-sort',
        createdTime: '2026-05-07T00:00:00.000Z',
        fields: {
          SKU: 'TRASH-SORT-1',
          Make: 'Pioneer',
          Model: 'SX-750',
          'Workflow Status': 'Unqualified',
          'Trash Status': 'Active Trash',
        },
      },
    ]);

    render(<UsedGearTrashSection onOpenReviewRecord={vi.fn()} />);

    await screen.findByText('Trash');
    expect(screen.getByRole('button', { name: 'Sort trash review queue by intake' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Batch' })).not.toBeInTheDocument();
  });

  it('filters trash rows by shared source or status fields and trash reason', async () => {
    loadTrashQueueMock.mockResolvedValue([
      {
        id: 'rec-trash-reason',
        createdTime: '2026-05-07T00:00:00.000Z',
        fields: {
          SKU: 'TRASH-REASON',
          Make: 'Pioneer',
          Model: 'SX-750',
          'Workflow Source': 'Manual Entry',
          'Workflow Status': 'Unqualified',
          'Unqualified Reason': 'Missing transformer cover',
          'Trash Status': 'Active Trash',
        },
      },
      {
        id: 'rec-trash-other',
        createdTime: '2026-05-07T00:00:00.000Z',
        fields: {
          SKU: 'TRASH-OTHER',
          Make: 'Luxman',
          Model: 'L-507',
          'Workflow Source': 'JotForm',
          'Workflow Status': 'Unqualified',
          'Unqualified Reason': 'Broken dial glass',
          'Trash Status': 'Active Trash',
        },
      },
    ]);

    render(<UsedGearTrashSection onOpenReviewRecord={vi.fn()} searchTerm="transformer cover" />);

    await screen.findByText('Trash');

    expect(screen.getAllByText('TRASH-REASON').length).toBeGreaterThan(0);
    expect(screen.queryByText('TRASH-OTHER')).not.toBeInTheDocument();
  });

  it('opens the dedicated trash review page from a compact queue card', async () => {
    const onOpenReviewRecord = vi.fn();

    loadTrashQueueMock.mockResolvedValue([
      {
        id: 'rec-trash',
        createdTime: '2026-05-07T00:00:00.000Z',
        fields: {
          SKU: 'TRASH-1',
          Make: 'Pioneer',
          Model: 'SX-750',
          'Workflow Status': 'Unqualified',
          'Trash Status': 'Active Trash',
          'Offer Amount': 100,
          'Qualification Notes': 'Customer clarified the power issue.',
        },
      },
    ]);

    render(<UsedGearTrashSection onOpenReviewRecord={onOpenReviewRecord} />);

    await screen.findByText('Trash');

    fireEvent.click(screen.getAllByRole('button', { name: 'Open Review' })[0]!);

    expect(onOpenReviewRecord).toHaveBeenCalledWith('rec-trash');
    expect(screen.queryByText(/^Unqualified$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Qualification Notes:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Pricing Gate:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Offer Amount:/i)).not.toBeInTheDocument();
  });

  it('opens each item in a multi-item trash group on its own', async () => {
    const onOpenReviewRecord = vi.fn();

    loadTrashQueueMock.mockResolvedValue([
      {
        id: 'rec-trash-a',
        createdTime: '2026-05-07T00:00:00.000Z',
        fields: {
          SKU: 'TRASH-A',
          Make: 'Pioneer',
          Model: 'SX-750',
          'Workflow Status': 'Unqualified',
          'Trash Status': 'Active Trash',
          'Pick Up ID': 'trash-set-a',
        },
      },
      {
        id: 'rec-trash-b',
        createdTime: '2026-05-07T00:00:00.000Z',
        fields: {
          SKU: 'TRASH-B',
          Make: 'Pioneer',
          Model: 'CT-F9191',
          'Workflow Status': 'Unqualified',
          'Trash Status': 'Active Trash',
          'Pick Up ID': 'trash-set-a',
        },
      },
    ]);

    render(<UsedGearTrashSection onOpenReviewRecord={onOpenReviewRecord} />);

    await screen.findByText('Trash');
    const openButtons = screen.getAllByRole('button', { name: 'Open Review' });
    expect(openButtons).toHaveLength(2);
    fireEvent.click(openButtons[1]);

    expect(onOpenReviewRecord).toHaveBeenCalledWith('rec-trash-b');
  });

  it('labels ungrouped trash records as single items', async () => {
    loadTrashQueueMock.mockResolvedValue([
      {
        id: 'rec-trash-single',
        createdTime: '2026-05-07T00:00:00.000Z',
        fields: {
          'Arrival Date': '2026-05-06',
          SKU: 'TRASH-SINGLE',
          Make: 'Pioneer',
          Model: 'SX-750',
          'Workflow Status': 'Unqualified',
          'Trash Status': 'Active Trash',
        },
      },
    ]);

    render(<UsedGearTrashSection onOpenReviewRecord={vi.fn()} />);

    await screen.findByText('Trash');

    expect(screen.queryByText('Single intake item')).not.toBeInTheDocument();
    expect(screen.getAllByRole('columnheader', { name: /Group/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('columnheader', { name: /Intake/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/May 6, 2026/i).length).toBeGreaterThan(0);
  });

  it('hides the duplicate operational action when review already targets the same trash route', async () => {
    loadTrashQueueMock.mockResolvedValue([
      {
        id: 'rec-trash-single',
        createdTime: '2026-05-07T00:00:00.000Z',
        fields: {
          SKU: 'TRASH-SINGLE',
          Make: 'Pioneer',
          Model: 'SX-750',
          'Workflow Status': 'Unqualified',
          'Trash Status': 'Active Trash',
        },
      },
    ]);

    render(<UsedGearTrashSection onOpenReviewRecord={vi.fn()} />);

    await screen.findAllByText('TRASH-SINGLE');

    expect(screen.queryByRole('button', { name: 'Open Operational Record' })).not.toBeInTheDocument();
  });

  it('hides items in Trash more than 90 days behind a toggle, without deleting them', async () => {
    const trashed = (id: string, sku: string, trashedAt?: string) => ({
      id,
      createdTime: '2026-01-02T00:00:00.000Z',
      fields: {
        SKU: sku, Make: 'Pioneer', Model: 'SX-750', 'Workflow Status': 'Unqualified', 'Trash Status': 'Active Trash',
        ...(trashedAt ? { 'Workflow Status Changed At': trashedAt } : {}),
      },
    });
    const old = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString();
    const recent = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    loadTrashQueueMock.mockResolvedValue([
      trashed('rec-old', 'TRASH-OLD', old),
      trashed('rec-recent', 'TRASH-RECENT', recent),
      trashed('rec-undated', 'TRASH-UNDATED'),
    ]);

    render(<UsedGearTrashSection onOpenReviewRecord={vi.fn()} />);

    await screen.findAllByText('TRASH-RECENT');
    expect(screen.getAllByText('TRASH-UNDATED').length).toBeGreaterThan(0);
    expect(screen.queryByText('TRASH-OLD')).not.toBeInTheDocument();
    expect(screen.getByText('1 item in Trash more than 90 days is hidden. Nothing is deleted.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show older items' }));
    expect(screen.getAllByText('TRASH-OLD').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Hide older items' })).toHaveAttribute('aria-pressed', 'true');
  });
});

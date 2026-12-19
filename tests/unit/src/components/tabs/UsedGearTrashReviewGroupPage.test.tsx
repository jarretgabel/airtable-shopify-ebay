import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UsedGearTrashReviewGroupPage } from '@/components/tabs/UsedGearTrashReviewGroupPage';

const {
  loadTrashGroupMock,
  navigateMock,
  permanentlyDeleteTrashRecordMock,
} = vi.hoisted(() => ({
  loadTrashGroupMock: vi.fn(),
  navigateMock: vi.fn(),
  permanentlyDeleteTrashRecordMock: vi.fn(),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useLocation: () => ({ search: '?reviewMode=test' }),
    useNavigate: () => navigateMock,
  };
});

vi.mock('@/services/usedGearQueue', () => ({
  loadTrashGroup: loadTrashGroupMock,
  permanentlyDeleteTrashRecord: permanentlyDeleteTrashRecordMock,
}));

vi.mock('@/services/inventoryDirectory', () => ({
  displayInventoryValue: (value: unknown) => String(value ?? 'N/A'),
}));

describe('UsedGearTrashReviewGroupPage', () => {
  beforeEach(() => {
    loadTrashGroupMock.mockReset();
    navigateMock.mockReset();
    permanentlyDeleteTrashRecordMock.mockReset();
    loadTrashGroupMock.mockResolvedValue({
      id: 'trash-set-a',
      key: 'trash-set-a',
      label: 'trash-set-a',
      description: 'Pickup group',
      records: [
        {
          id: 'rec-trash-1',
          createdTime: '2026-05-09T00:00:00.000Z',
          fields: {
            SKU: 'SKU-TRASH-1',
            Make: 'Pioneer',
            Model: 'SX-780',
            'Workflow Status': 'Unqualified',
            'Trash Status': 'Active Trash',
            'Qualification Notes': 'Recovered after visual inspection.',
            'Unqualified Reason': 'Cabinet damage beyond resale standards.',
            'Offer Amount': 150,
            'Confirmed Grand Total': 150,
          },
        },
        {
          id: 'rec-trash-2',
          createdTime: '2026-05-10T00:00:00.000Z',
          fields: {
            SKU: 'SKU-TRASH-2',
            Make: 'Pioneer',
            Model: 'CT-F9191',
            'Workflow Status': 'Unqualified',
            'Trash Status': 'Active Trash',
            'Qualification Notes': 'Recovered after visual inspection.',
            'Unqualified Reason': 'Matching set item also failed intake inspection.',
            'Offer Amount': 95,
            'Confirmed Grand Total': 95,
          },
        },
      ],
    });
  });

  it('has no group-wide restore or re-qualify, and opens each item on its own page', async () => {
    render(
      <UsedGearTrashReviewGroupPage
        groupId="trash-set-a"
        onOpenManualIntake={vi.fn()}
      />,
    );

    await screen.findByText('Delete From Workflow');
    expect(screen.queryByRole('button', { name: 'Restore To Parking Lot' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Re-qualify Into Parking Lot' })).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Open Item' })[1]!);
    expect(navigateMock).toHaveBeenCalledWith({ pathname: '/trash-review/review/rec-trash-2', search: '?reviewMode=test' });
  });

  it('deletes every row from the grouped trash review page', async () => {
    permanentlyDeleteTrashRecordMock.mockResolvedValue(undefined);

    render(
      <UsedGearTrashReviewGroupPage
        groupId="trash-set-a"
        onOpenManualIntake={vi.fn()}
      />,
    );

    await screen.findByText('Delete From Workflow');
    fireEvent.click(screen.getByRole('button', { name: 'Delete Group Permanently' }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Permanently' }));

    await waitFor(() => {
      expect(permanentlyDeleteTrashRecordMock).toHaveBeenCalledWith('rec-trash-1');
      expect(permanentlyDeleteTrashRecordMock).toHaveBeenCalledWith('rec-trash-2');
    });

    expect(navigateMock).toHaveBeenCalledWith({
      pathname: '/trash-review',
      search: '?reviewMode=test',
      hash: '#used-gear-trash',
    });
  });
});
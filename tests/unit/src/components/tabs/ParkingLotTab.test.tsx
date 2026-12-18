import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ParkingLotTab } from '@/components/tabs/ParkingLotTab';

const { loadParkingLotQueueMock, markPendingReviewUnqualifiedMock } = vi.hoisted(() => ({
  loadParkingLotQueueMock: vi.fn(),
  markPendingReviewUnqualifiedMock: vi.fn(),
}));

vi.mock('@/services/usedGearQueue', async () => {
  const actual = await vi.importActual<typeof import('@/services/usedGearQueue')>('@/services/usedGearQueue');
  return {
    ...actual,
    loadParkingLotQueue: loadParkingLotQueueMock,
    markPendingReviewUnqualified: markPendingReviewUnqualifiedMock,
  };
});

function LocationState() {
  const location = useLocation();
  return <div data-testid="location-state">{`${location.pathname}${location.search}${location.hash}`}</div>;
}

describe('ParkingLotTab', () => {
  beforeEach(() => {
    loadParkingLotQueueMock.mockReset();
    loadParkingLotQueueMock.mockResolvedValue([
      {
        id: 'rec-jotform',
        createdTime: '2026-05-07T00:00:00.000Z',
        fields: {
          SKU: 'WF-1',
          Make: 'McIntosh',
          Model: 'MC240',
          'Workflow Status': 'Pending Review',
          'Workflow Source': 'JotForm',
        },
      },
      {
        id: 'rec-manual',
        createdTime: '2026-05-08T00:00:00.000Z',
        fields: {
          SKU: 'WF-2',
          Make: 'Pioneer',
          Model: 'SX-1250',
          'Workflow Status': 'Accepted - Awaiting Arrival',
          'Workflow Source': 'Manual Entry',
        },
      },
      {
        id: 'rec-missing-item',
        createdTime: '2026-05-09T00:00:00.000Z',
        fields: {
          SKU: 'WF-3',
          Make: 'Marantz',
          Model: '8B',
          'Workflow Status': 'Accepted - Arrived, Awaiting Missing Item',
          'Workflow Source': 'JotForm',
        },
      },
      {
        id: 'rec-stale-accepted',
        createdTime: '2026-05-10T00:00:00.000Z',
        fields: {
          Make: 'Sansui',
          Model: 'AU-717',
          'Workflow Status': 'Pending Review',
          'Workflow Source': 'JotForm',
          'Qualification Complete': true,
          'Accepted At': '2026-05-10T10:00:00.000Z',
          'Accepted By': 'Taylor Reviewer',
          'Arrival Date': '2026-05-10',
        },
      },
    ]);
  });

  it('stores the intake source filter in route state', async () => {
    render(
      <MemoryRouter initialEntries={['/parking-lot']}>
        <ParkingLotTab currentUserName="Taylor Reviewer" />
        <LocationState />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(loadParkingLotQueueMock).toHaveBeenCalledTimes(1);
    });

    expect(await screen.findByText('Accepted - Awaiting Arrival')).toBeInTheDocument();
    expect((await screen.findAllByText('Accepted - Arrived, Awaiting Missing Item')).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText('Filter Parking Lot by source'), { target: { value: 'JotForm' } });

    await waitFor(() => {
      expect(screen.getByTestId('location-state')).toHaveTextContent('/parking-lot?workflowParkingLotSource=JotForm#used-gear-parking-lot');
    });

    expect(screen.getByText('McIntosh · MC240')).toBeInTheDocument();
    expect(screen.getByText('Sansui · AU-717')).toBeInTheDocument();
    expect(screen.queryByText('Pioneer · SX-1250')).not.toBeInTheDocument();
  });

  it('routes accepted-marker records to the arrival review page', async () => {
    render(
      <MemoryRouter initialEntries={['/parking-lot']}>
        <ParkingLotTab currentUserName="Taylor Reviewer" />
        <LocationState />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(loadParkingLotQueueMock).toHaveBeenCalledTimes(1);
    });

    const row = (await screen.findByText('Sansui · AU-717')).closest('tr');
    expect(row).not.toBeNull();
    fireEvent.click(within(row as HTMLTableRowElement).getByLabelText('Open Review'));

    await waitFor(() => {
      expect(screen.getByTestId('location-state')).toHaveTextContent('/parking-lot/arrival/rec-stale-accepted');
    });
  });
  it('collapses a multi-item submission and shows who submitted it', async () => {
    loadParkingLotQueueMock.mockResolvedValue([
      { id: 'rec-b1', createdTime: '2026-05-07T00:00:00.000Z', fields: { Make: 'Krell', Model: 'KSA-50', 'Pick Up ID': '4020', 'Acquired From': 'Pat Seller', 'Workflow Status': 'Pending Review', 'Workflow Source': 'JotForm' } },
      { id: 'rec-b2', createdTime: '2026-05-07T00:00:00.000Z', fields: { Make: 'Krell', Model: 'KSP-7B', 'Pick Up ID': '4020', 'Acquired From': 'Pat Seller', 'Workflow Status': 'Pending Review', 'Workflow Source': 'JotForm' } },
      { id: 'rec-single', createdTime: '2026-05-08T00:00:00.000Z', fields: { Make: 'Pioneer', Model: 'SX-1250', 'Acquired From': 'Sam Solo', 'Workflow Status': 'Pending Review', 'Workflow Source': 'Manual Entry' } },
    ]);

    render(
      <MemoryRouter initialEntries={['/parking-lot']}>
        <ParkingLotTab currentUserName="Taylor Reviewer" />
      </MemoryRouter>,
    );

    expect(await screen.findByText('2 items submitted')).toBeInTheDocument();
    expect(screen.getByText('by Pat Seller')).toBeInTheDocument();
    expect(screen.getByText('Sam Solo')).toBeInTheDocument();
    expect(screen.queryByText('Krell · KSA-50')).not.toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: 'Expand pickup set 4020 (2 items)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);

    expect(screen.getByText('Krell · KSA-50')).toBeInTheDocument();
    expect(screen.getByText('Krell · KSP-7B')).toBeInTheDocument();
    expect(screen.queryByText('2 items submitted')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Collapse pickup set 4020 (2 items)' })).toHaveAttribute('aria-expanded', 'true');
  });
  it('sends a selected batch and a single row to Trash with one reason', async () => {
    markPendingReviewUnqualifiedMock.mockReset();
    markPendingReviewUnqualifiedMock.mockImplementation(async (id: string) => ({ id, createdTime: '', fields: {} }));
    loadParkingLotQueueMock.mockResolvedValue([
      { id: 'rec-b1', createdTime: '2026-05-07T00:00:00.000Z', fields: { Make: 'Krell', Model: 'KSA-50', 'Pick Up ID': '4020', 'Workflow Status': 'Pending Review', 'Workflow Source': 'JotForm' } },
      { id: 'rec-b2', createdTime: '2026-05-07T00:00:00.000Z', fields: { Make: 'Krell', Model: 'KSP-7B', 'Pick Up ID': '4020', 'Workflow Status': 'Pending Review', 'Workflow Source': 'JotForm' } },
      { id: 'rec-single', createdTime: '2026-05-08T00:00:00.000Z', fields: { Make: 'Pioneer', Model: 'SX-1250', 'Workflow Status': 'Pending Review', 'Workflow Source': 'Manual Entry' } },
      { id: 'rec-keep', createdTime: '2026-05-09T00:00:00.000Z', fields: { Make: 'Marantz', Model: '8B', 'Workflow Status': 'Pending Review', 'Workflow Source': 'Manual Entry' } },
    ]);

    render(
      <MemoryRouter initialEntries={['/parking-lot']}>
        <ParkingLotTab currentUserName="Taylor Reviewer" />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByLabelText('Select all 2 items in pickup set 4020'));
    fireEvent.click(screen.getByLabelText('Select Pioneer · SX-1250'));
    expect(screen.getByText('3 selected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Send to Trash' }));
    const submit = screen.getByRole('button', { name: 'Send 3 items to Trash' });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Unqualified reason'), { target: { value: 'Not a fit' } });
    fireEvent.click(submit);

    expect(await screen.findByText('Sent 3 items to Trash Review.')).toBeInTheDocument();
    expect(markPendingReviewUnqualifiedMock.mock.calls.map(([id]) => id).sort()).toEqual(['rec-b1', 'rec-b2', 'rec-single']);
    expect(markPendingReviewUnqualifiedMock).toHaveBeenCalledWith('rec-single', 'Not a fit');
    expect(screen.queryByText('2 items submitted')).not.toBeInTheDocument();
    expect(screen.queryByText('Pioneer · SX-1250')).not.toBeInTheDocument();
    expect(screen.getByText('Marantz · 8B')).toBeInTheDocument();
    expect(screen.queryByText(/selected$/)).not.toBeInTheDocument();
  });
});
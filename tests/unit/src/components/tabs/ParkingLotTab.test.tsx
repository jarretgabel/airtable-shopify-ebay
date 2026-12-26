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

    expect(screen.queryByText('McIntosh · MC240')).not.toBeInTheDocument();
    expect(screen.getByText('Sansui · AU-717')).toBeInTheDocument();
    expect(screen.queryByText('Pioneer · SX-1250')).not.toBeInTheDocument();
  });

  it('opens a Parking Lot item on its intake form', async () => {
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
      expect(screen.getByTestId('location-state')).toHaveTextContent(/^\/manual-intake\/rec-stale-accepted$/);
    });
  });
  it('collapses a multi-item submission and shows who submitted it', async () => {
    loadParkingLotQueueMock.mockResolvedValue([
      { id: 'rec-b1', createdTime: '2026-05-07T00:00:00.000Z', fields: { Make: 'Krell', Model: 'KSA-50', 'Pick Up ID': '4020', 'Acquired From': 'Pat Seller', 'Workflow Status': 'Accepted - Awaiting Arrival', 'Workflow Source': 'JotForm' } },
      { id: 'rec-b2', createdTime: '2026-05-07T00:00:00.000Z', fields: { Make: 'Krell', Model: 'KSP-7B', 'Pick Up ID': '4020', 'Acquired From': 'Pat Seller', 'Workflow Status': 'Accepted - Awaiting Arrival', 'Workflow Source': 'JotForm' } },
      { id: 'rec-single', createdTime: '2026-05-08T00:00:00.000Z', fields: { Make: 'Pioneer', Model: 'SX-1250', 'Acquired From': 'Sam Solo', 'Workflow Status': 'Accepted - Awaiting Arrival', 'Workflow Source': 'Manual Entry' } },
    ]);

    render(
      <MemoryRouter initialEntries={['/parking-lot']}>
        <ParkingLotTab currentUserName="Taylor Reviewer" />
        <LocationState />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Krell · KSA-50, Krell · KSP-7B')).toBeInTheDocument();
    expect(screen.getByText('Pat Seller')).toBeInTheDocument();
    expect(screen.getByText('Sam Solo')).toBeInTheDocument();
    expect(screen.queryByText('Krell · KSA-50')).not.toBeInTheDocument();

    expect(screen.queryByRole('columnheader', { name: 'Batch' })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'SKU' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Source' })).not.toBeInTheDocument();
    const summaryRow = screen.getByText('Krell · KSA-50, Krell · KSP-7B').closest('tr') as HTMLTableRowElement;
    expect(within(summaryRow).getByRole('button', { name: 'Open pickup set 4020' })).toBeInTheDocument();
    expect([...summaryRow.querySelectorAll('td')].map((cell) => cell.textContent)).toEqual([
      '2', 'N/A', 'Krell · KSA-50, Krell · KSP-7B', 'Accepted - Awaiting Arrival', 'Pat Seller', 'May 7, 2026', '',
    ]);

    const toggle = screen.getByRole('button', { name: 'Expand pickup set 4020 (2 items)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);

    expect(screen.getByText('Krell · KSA-50')).toBeInTheDocument();
    expect(screen.getByText('Krell · KSP-7B')).toBeInTheDocument();
    expect(screen.queryByText('Krell · KSA-50, Krell · KSP-7B')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Collapse pickup set 4020 (2 items)' })).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Open pickup set 4020' }));
    expect(screen.getByTestId('location-state')).toHaveTextContent(/^\/manual-intake\/rec-b1$/);
  });
  it('marks values that differ within a collapsed submission', async () => {
    loadParkingLotQueueMock.mockResolvedValue([
      { id: 'rec-b1', createdTime: '2026-05-07T00:00:00.000Z', fields: { SKU: '101', Make: 'Krell', Model: 'KSA-50', 'Pick Up ID': '4020', 'Workflow Status': 'Accepted - Awaiting Arrival', 'Workflow Source': 'JotForm' } },
      { id: 'rec-b2', createdTime: '2026-05-09T00:00:00.000Z', fields: { SKU: '102', Make: 'Krell', Model: 'KSP-7B', 'Pick Up ID': '4020', 'Workflow Status': 'Accepted - Arrived, Awaiting Missing Item', 'Workflow Source': 'Manual Entry' } },
    ]);

    render(
      <MemoryRouter initialEntries={['/parking-lot']}>
        <ParkingLotTab currentUserName="Taylor Reviewer" />
      </MemoryRouter>,
    );

    const cells = [...((await screen.findByText('Krell · KSA-50, Krell · KSP-7B')).closest('tr') as HTMLTableRowElement).querySelectorAll('td')];
    expect([1, 3, 4, 5].map((index) => cells[index].textContent)).toEqual(['101, 102', 'Mixed', '-', 'May 9, 2026']);
    expect(within(cells[3]).getByText('Mixed')).toHaveAttribute('title', 'Accepted - Awaiting Arrival, Accepted - Arrived, Awaiting Missing Item');
  });
  it('opens a collapsed submission on its first item', async () => {
    loadParkingLotQueueMock.mockResolvedValue(['rec-b1', 'rec-b2'].map((id) => ({
      id,
      createdTime: '2026-05-07T00:00:00.000Z',
      fields: { Make: 'Krell', Model: id, 'Pick Up ID': '4020', 'Workflow Status': 'Accepted - Awaiting Arrival' },
    })));

    render(
      <MemoryRouter initialEntries={['/parking-lot']}>
        <ParkingLotTab currentUserName="Taylor Reviewer" />
        <LocationState />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Open pickup set 4020' }));
    expect(screen.getByTestId('location-state')).toHaveTextContent(/^\/manual-intake\/rec-b1$/);
  });
  it('has no row checkboxes or bulk Send to Trash', async () => {
    render(
      <MemoryRouter initialEntries={['/parking-lot']}>
        <ParkingLotTab currentUserName="Taylor Reviewer" />
      </MemoryRouter>,
    );

    await screen.findAllByRole('row');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send to Trash' })).not.toBeInTheDocument();
  });
});

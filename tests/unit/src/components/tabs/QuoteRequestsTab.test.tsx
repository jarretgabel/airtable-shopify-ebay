import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QuoteRequestsTab } from '@/components/tabs/QuoteRequestsTab';

const { loadParkingLotQueueMock, loadTrashQueueMock } = vi.hoisted(() => ({
  loadParkingLotQueueMock: vi.fn(),
  loadTrashQueueMock: vi.fn(),
}));

vi.mock('@/services/usedGearQueue', async () => {
  const actual = await vi.importActual<typeof import('@/services/usedGearQueue')>('@/services/usedGearQueue');
  return { ...actual, loadParkingLotQueue: loadParkingLotQueueMock, loadTrashQueue: loadTrashQueueMock };
});

function LocationState() {
  const location = useLocation();
  return <div data-testid="location-state">{`${location.pathname}${location.search}`}</div>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QuoteRequestsTab currentUserName="Taylor Reviewer" />
      <LocationState />
    </MemoryRouter>,
  );
}

describe('QuoteRequestsTab', () => {
  beforeEach(() => {
    loadParkingLotQueueMock.mockReset();
    loadTrashQueueMock.mockReset();
    loadParkingLotQueueMock.mockResolvedValue([
      { id: 'rec-review', createdTime: '2026-05-07T00:00:00.000Z', fields: { Make: 'McIntosh', Model: 'MC240', 'Workflow Status': 'Pending Review', 'Workflow Source': 'JotForm' } },
      { id: 'rec-accepted', createdTime: '2026-05-08T00:00:00.000Z', fields: { Make: 'Pioneer', Model: 'SX-1250', 'Workflow Status': 'Accepted - Awaiting Arrival', 'Workflow Source': 'Manual Entry' } },
    ]);
    loadTrashQueueMock.mockResolvedValue([
      { id: 'rec-trash', createdTime: '2026-05-09T00:00:00.000Z', fields: { Make: 'Marantz', Model: '8B', 'Workflow Status': 'Unqualified', 'Trash Status': 'Active Trash' } },
    ]);
  });

  it('lists only items waiting for review and opens them under Quote Requests', async () => {
    renderAt('/quote-requests');

    const row = (await screen.findByText('McIntosh · MC240')).closest('tr');
    expect(screen.queryByText('Pioneer · SX-1250')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Status' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'SKU' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Source' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Filter Quote Requests by source')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pending Review' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(within(row as HTMLTableRowElement).getByLabelText('Open Review'));
    await waitFor(() => expect(screen.getByTestId('location-state')).toHaveTextContent(/^\/quote-requests\/rec-review$/));
  });

  it('switches to the Trash view and keeps it in the URL', async () => {
    renderAt('/quote-requests?workflowParkingLotSearch=mcintosh');
    await screen.findByText('McIntosh · MC240');

    fireEvent.click(screen.getByRole('button', { name: 'Trash' }));

    await waitFor(() => expect(screen.getByTestId('location-state')).toHaveTextContent(/^\/quote-requests\?view=trash$/));
    expect(await screen.findByText(/Marantz/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trash' })).toHaveAttribute('aria-pressed', 'true');
    expect(loadParkingLotQueueMock).toHaveBeenCalledTimes(1);
  });
});

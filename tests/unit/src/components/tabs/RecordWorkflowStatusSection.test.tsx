import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordWorkflowStatusSection } from '@/components/tabs/RecordWorkflowStatusSection';

const { moveUsedGearWorkflowRecordMock, navigateMock } = vi.hoisted(() => ({
  moveUsedGearWorkflowRecordMock: vi.fn(),
  navigateMock: vi.fn(),
}));

vi.mock('@/services/usedGearQueue', () => ({ moveUsedGearWorkflowRecord: moveUsedGearWorkflowRecordMock }));
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  useNavigate: () => navigateMock,
}));

const record = { id: 'recList1', createdTime: '2026-12-01T00:00:00.000Z', fields: { 'Workflow Status': 'Awaiting Pre-Listing Review' } };

function renderSection(hasUnsavedChanges = false) {
  return render(
    <MemoryRouter initialEntries={['/listings/recList1']}>
      <RecordWorkflowStatusSection record={record} hasUnsavedChanges={hasUnsavedChanges} disabled={false} />
    </MemoryRouter>,
  );
}

describe('RecordWorkflowStatusSection', () => {
  beforeEach(() => {
    moveUsedGearWorkflowRecordMock.mockReset();
    navigateMock.mockReset();
  });

  it('moves the item back to Photography and opens that page', async () => {
    moveUsedGearWorkflowRecordMock.mockResolvedValue(record);
    renderSection();

    fireEvent.change(screen.getByLabelText('Workflow Status'), { target: { value: 'Photography In Progress' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Status' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move item' }));

    await waitFor(() => {
      expect(moveUsedGearWorkflowRecordMock).toHaveBeenCalledWith('recList1', record.fields, 'Photography In Progress');
    });
    expect(navigateMock).toHaveBeenCalledWith('/photography/recList1');
  });

  it('does nothing until Save Status is pressed', () => {
    renderSection();
    const saveButton = screen.getByRole('button', { name: 'Save Status' });
    expect(saveButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Workflow Status'), { target: { value: 'Photography In Progress' } });

    expect(screen.getByLabelText('Workflow Status')).toHaveValue('Photography In Progress');
    expect(saveButton).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Move item' })).not.toBeInTheDocument();
    expect(moveUsedGearWorkflowRecordMock).not.toHaveBeenCalled();
  });

  it('is off while listing edits are unsaved', () => {
    renderSection(true);
    expect(screen.getByLabelText('Workflow Status')).toBeDisabled();
    expect(screen.getByText(/Save Updates first/)).toBeInTheDocument();
  });

  it('shows the error and stays put when the move fails', async () => {
    moveUsedGearWorkflowRecordMock.mockRejectedValue(new Error('Server said no'));
    renderSection();

    fireEvent.change(screen.getByLabelText('Workflow Status'), { target: { value: 'Testing In Progress' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Status' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move item' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Server said no');
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('stays on the page and hands back the moved record when onMoved is given', async () => {
    const moved = { ...record, fields: { 'Workflow Status': 'Testing In Progress' } };
    moveUsedGearWorkflowRecordMock.mockResolvedValue(moved);
    const onMoved = vi.fn();
    render(
      <MemoryRouter initialEntries={['/workflow-hub/recList1']}>
        <RecordWorkflowStatusSection record={record} onMoved={onMoved} />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Workflow Status'), { target: { value: 'Testing In Progress' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Status' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move item' }));

    await waitFor(() => expect(onMoved).toHaveBeenCalledWith(moved));
    expect(await screen.findByRole('status')).toHaveTextContent('Moved to Testing In Progress.');
    expect(navigateMock).not.toHaveBeenCalled();
  });
});

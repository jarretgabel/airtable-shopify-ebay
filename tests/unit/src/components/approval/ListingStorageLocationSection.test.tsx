import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ListingStorageLocationSection } from '@/components/approval/ListingStorageLocationSection';

const { saveUsedGearStorageLocationMock } = vi.hoisted(() => ({ saveUsedGearStorageLocationMock: vi.fn() }));

vi.mock('@/services/usedGearQueue', () => ({ saveUsedGearStorageLocation: saveUsedGearStorageLocationMock }));

const record = { id: 'recList1', createdTime: '2026-12-01T00:00:00.000Z', fields: { 'Storage Location': 'Bin 6' } };

describe('ListingStorageLocationSection', () => {
  beforeEach(() => {
    saveUsedGearStorageLocationMock.mockReset();
  });

  it('shows the stored value and saves only Storage Location for the item', async () => {
    saveUsedGearStorageLocationMock.mockResolvedValue({ ...record, fields: { 'Storage Location': 'Palette 3' } });
    render(<ListingStorageLocationSection record={record} disabled={false} />);

    const input = screen.getByLabelText('Storage Location');
    const saveButton = screen.getByRole('button', { name: 'Save Location' });
    expect(input).toHaveValue('Bin 6');
    expect(saveButton).toBeDisabled();

    fireEvent.change(input, { target: { value: 'Palette 3' } });
    fireEvent.click(saveButton);

    await waitFor(() => expect(saveUsedGearStorageLocationMock).toHaveBeenCalledWith('recList1', 'Palette 3'));
    expect(await screen.findByText('Storage Location saved.')).toBeInTheDocument();
    expect(screen.getByLabelText('Storage Location')).toHaveValue('Palette 3');
  });

  it('shows the error when the save fails', async () => {
    saveUsedGearStorageLocationMock.mockRejectedValue(new Error('Save failed.'));
    render(<ListingStorageLocationSection record={record} disabled={false} />);

    fireEvent.change(screen.getByLabelText('Storage Location'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Location' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Save failed.');
  });
});

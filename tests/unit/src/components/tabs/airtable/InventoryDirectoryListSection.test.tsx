import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InventoryDirectoryListSection } from '@/components/tabs/airtable/InventoryDirectoryListSection';

describe('InventoryDirectoryListSection', () => {
  it('renders record directory statuses as chips in their own column', () => {
    render(
      <InventoryDirectoryListSection
        records={[
          {
            id: 'rec-directory-1',
            createdTime: '2026-05-07T00:00:00.000Z',
            fields: {
              SKU: 'DIR-1',
              Make: 'McIntosh',
              Model: 'MC240',
              'Component Type': 'Amplifier',
              Status: 'Testing In Progress',
              'Workflow Source': 'JotForm',
              'Arrival Date': '2026-05-06',
              'Storage Location': 'Bin 6',
            },
          },
        ]}
        totalCount={1}
        searchTerm=""
        statusFilter="all"
        sortMode="intake-newest"
        statusOptions={['Testing In Progress']}
        onSearchTermChange={vi.fn()}
        onStatusFilterChange={vi.fn()}
        onSortModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onSelectRecord={vi.fn()}
        getNextStepLabel={() => null}
      />,
    );

    expect(screen.getAllByRole('columnheader', { name: /Status/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('columnheader', { name: /Source/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('columnheader', { name: /Intake/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Testing In Progress').length).toBeGreaterThan(0);
    expect(screen.getByText('Quote Request')).toBeInTheDocument();
    expect(screen.getByText('May 6, 2026')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader', { name: /Storage/i }).length).toBeGreaterThan(0);
    expect(screen.getByText('Bin 6')).toBeInTheDocument();
    expect(screen.queryByText('Amplifier')).not.toBeInTheDocument();
  });

  it('passes through the status filter and row actions', () => {
    const onStatusFilterChange = vi.fn();
    const onSortModeChange = vi.fn();
    const onSelectRecord = vi.fn();
    const onOpenSecondaryAction = vi.fn();

    render(
      <InventoryDirectoryListSection
        records={[
          {
            id: 'rec-directory-2',
            createdTime: '2026-05-07T00:00:00.000Z',
            fields: {
              SKU: 'DIR-2',
              Make: 'Pioneer',
              Model: 'SX-1250',
              Component: 'Receiver',
              'Workflow Status': 'Awaiting Pre-Listing Review',
            },
          },
        ]}
        totalCount={1}
        searchTerm=""
        statusFilter="all"
        sortMode="intake-newest"
        statusOptions={['Awaiting Pre-Listing Review']}
        onSearchTermChange={vi.fn()}
        onStatusFilterChange={onStatusFilterChange}
        onSortModeChange={onSortModeChange}
        onRefresh={vi.fn()}
        onSelectRecord={onSelectRecord}
        getNextStepLabel={() => 'Open Listings'}
        onOpenNextStep={vi.fn()}
        getSecondaryActionLabel={() => 'Edit Intake'}
        onOpenSecondaryAction={onOpenSecondaryAction}
      />,
    );

    fireEvent.change(screen.getByLabelText('Filter inventory by status'), { target: { value: 'Awaiting Pre-Listing Review' } });
    expect(onStatusFilterChange).toHaveBeenCalledWith('Awaiting Pre-Listing Review');

    fireEvent.click(screen.getByRole('button', { name: 'Sort workflow hub directory by intake date' }));
    expect(onSortModeChange).toHaveBeenCalledWith('intake-oldest');

    fireEvent.click(screen.getByRole('button', { name: 'Sort workflow hub directory by SKU' }));
    expect(onSortModeChange).toHaveBeenCalledWith('sku-asc');

    expect(screen.getByRole('button', { name: 'Open Listings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Intake' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Edit Intake' }));
    expect(onOpenSecondaryAction).toHaveBeenCalledWith(expect.objectContaining({ id: 'rec-directory-2' }));

    fireEvent.click(screen.getByRole('button', { name: 'Open Workflow Snapshot' }));
    expect(onSelectRecord).toHaveBeenCalledWith('rec-directory-2');
  });

  it('falls back to item title and workflow status when make/model are missing', () => {
    render(
      <InventoryDirectoryListSection
        records={[
          {
            id: 'rec-directory-3',
            createdTime: '2026-05-11T00:00:00.000Z',
            fields: {
              SKU: 'DIR-3',
              'Item Title': 'Thorens TD 124 Vintage Turntable',
              'Workflow Status': 'Awaiting Pre-Listing Review',
            },
          },
        ]}
        totalCount={1}
        searchTerm=""
        statusFilter="all"
        sortMode="intake-newest"
        statusOptions={['Awaiting Pre-Listing Review']}
        onSearchTermChange={vi.fn()}
        onStatusFilterChange={vi.fn()}
        onSortModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onSelectRecord={vi.fn()}
        getNextStepLabel={() => null}
      />,
    );

    expect(screen.getByText('DIR-3')).toBeInTheDocument();
    expect(screen.getByText('Thorens TD 124 Vintage Turntable')).toBeInTheDocument();
    expect(screen.getAllByText('Awaiting Pre-Listing Review').length).toBeGreaterThan(0);
  });

  it('allows callers to override the item label source', () => {
    render(
      <InventoryDirectoryListSection
        records={[
          {
            id: 'rec-directory-4',
            createdTime: '2026-05-11T00:00:00.000Z',
            fields: {
              SKU: 'DIR-4',
              Make: 'Thorens',
              Model: 'TD 124',
              'Item Title': 'Stored Workflow Title',
              'Workflow Status': 'Awaiting Pre-Listing Review',
            },
          },
        ]}
        totalCount={1}
        searchTerm=""
        statusFilter="all"
        sortMode="intake-newest"
        statusOptions={['Awaiting Pre-Listing Review']}
        onSearchTermChange={vi.fn()}
        onStatusFilterChange={vi.fn()}
        onSortModeChange={vi.fn()}
        onRefresh={vi.fn()}
        onSelectRecord={vi.fn()}
        getNextStepLabel={() => null}
        getItemLabel={(record) => String(record.fields['Item Title'] ?? '')}
      />,
    );

    expect(screen.getByText('Stored Workflow Title')).toBeInTheDocument();
    expect(screen.queryByText('Thorens · TD 124')).not.toBeInTheDocument();
  });

  it('shows only the table, with no photo view toggle', () => {
    window.localStorage.setItem('signalPath.hubViewMode', 'cards');

    render(
      <InventoryDirectoryListSection
        records={[
          {
            id: 'rec-card-1',
            createdTime: '2026-05-07T00:00:00.000Z',
            fields: { SKU: 'CARD-1', Make: 'Krell', Model: 'S-300i', Status: 'Testing In Progress', 'Workflow Source': 'JotForm', 'Arrival Date': '2026-05-06' },
          },
        ]}
        totalCount={1}
        searchTerm=""
        statusFilter="all"
        sortMode="intake-newest"
        statusOptions={['Testing In Progress']}
        onSearchTermChange={vi.fn()}
        onStatusFilterChange={vi.fn()}
        onSortModeChange={vi.fn()}
        onSelectRecord={vi.fn()}
      />,
    );

    expect(screen.getAllByRole('columnheader', { name: /Status/i }).length).toBeGreaterThan(0);
    expect(screen.getByText('CARD-1')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'View as' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Photos' })).not.toBeInTheDocument();
    window.localStorage.removeItem('signalPath.hubViewMode');
  });
});

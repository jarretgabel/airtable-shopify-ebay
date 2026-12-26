import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { IntakeItemsMatrix } from '@/components/app/IntakeItemsMatrix';
import { getIntakeItemsMatrixMinWidthRem } from '@/components/app/intakeItemsMatrixWidth';

describe('IntakeItemsMatrix', () => {
  it('keeps room for flexible columns when fixed columns are wide', () => {
    // Workflow Hub: 51rem of fixed columns plus one flexible Item column.
    expect(getIntakeItemsMatrixMinWidthRem(['9rem', 'minmax(0,1.55fr)', '9rem', '14rem', '8rem', '11rem'])).toBe(65);
  });

  it('never goes below the original 760px minimum and counts px and group columns', () => {
    expect(getIntakeItemsMatrixMinWidthRem(['8rem', undefined])).toBe(47.5);
    expect(getIntakeItemsMatrixMinWidthRem(['320px', '20rem', '1fr'], 3.5)).toBe(57.5);
  });

  it('sets the table minimum width and only gives plain lengths a column width', () => {
    const { container } = render(
      <IntakeItemsMatrix
        items={[{ id: 'a' }]}
        getItemKey={(item) => item.id}
        columns={[
          { key: 'sku', label: 'SKU', width: '30rem', renderCell: () => 'A-1' },
          { key: 'item', label: 'Item', width: 'minmax(0,1.5fr)', renderCell: () => 'Krell' },
          { key: 'status', label: 'Status', width: '20rem', renderCell: () => 'Testing' },
        ]}
      />,
    );

    expect(screen.getByText('Krell')).toBeInTheDocument();
    expect(container.querySelector('table')).toHaveStyle({ minWidth: '64rem' });
    const cols = container.querySelectorAll('col');
    expect(cols[0]).toHaveStyle({ width: '30rem' });
    expect(cols[1].getAttribute('style')).toBeNull();
  });
  it('renders one summary row for a collapsed group', () => {
    render(
      <IntakeItemsMatrix
        groups={[
          { id: 'g1', label: 'G1', description: 'Pickup group', items: [{ id: 'a' }, { id: 'b' }] },
          { id: 'g2', label: 'G2', description: 'Single record', items: [{ id: 'c' }] },
        ]}
        getItemKey={(item) => item.id}
        columns={[
          { key: 'id', label: 'ID', renderCell: (item) => `item-${item.id}` },
          { key: 'x', label: 'X', renderCell: () => 'x' },
        ]}
        renderGroupCell={(group) => group.label}
        renderCollapsedGroup={(group) => (group.id === 'g1' ? 'Batch summary' : null)}
      />,
    );

    const summary = screen.getByText('Batch summary');
    expect(summary).toHaveAttribute('colSpan', '2');
    expect(screen.queryByText('item-a')).not.toBeInTheDocument();
    expect(screen.getByText('item-c')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });

  it('puts a collapsed group action under the last column', () => {
    render(
      <IntakeItemsMatrix
        groups={[{ id: 'g1', label: 'G1', description: 'Pickup group', items: [{ id: 'a' }, { id: 'b' }] }]}
        getItemKey={(item) => item.id}
        columns={[
          { key: 'id', label: 'ID', renderCell: (item) => item.id },
          { key: 'x', label: 'X', renderCell: () => 'x' },
          { key: 'actions', label: 'Actions', renderCell: () => 'Open' },
        ]}
        renderCollapsedGroup={() => 'Batch summary'}
        renderCollapsedGroupAction={(group) => `Open ${group.label}`}
      />,
    );

    expect(screen.getByText('Batch summary')).toHaveAttribute('colSpan', '2');
    expect(screen.getAllByRole('cell')[1]).toHaveTextContent('Open G1');
  });
});

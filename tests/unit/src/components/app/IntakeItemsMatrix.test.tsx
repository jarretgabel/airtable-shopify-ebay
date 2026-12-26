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
  it('renders one row for a collapsed group, filled column by column', () => {
    render(
      <IntakeItemsMatrix
        groups={[
          { id: 'g1', label: 'G1', description: 'Pickup group', items: [{ id: 'a' }, { id: 'b' }] },
          { id: 'g2', label: 'G2', description: 'Single record', items: [{ id: 'c' }] },
        ]}
        getItemKey={(item) => item.id}
        columns={[
          { key: 'id', label: 'ID', renderCell: (item) => `item-${item.id}`, renderCollapsedCell: (group) => `${group.items.length} items` },
          { key: 'x', label: 'X', renderCell: () => 'x' },
          { key: 'actions', label: 'Actions', renderCell: () => 'Open', renderCollapsedCell: (group) => `Open ${group.label}` },
        ]}
        renderGroupCell={(group) => group.label}
        isGroupCollapsed={(group) => group.items.length > 1}
      />,
    );

    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect([...rows[1].querySelectorAll('td')].map((cell) => cell.textContent)).toEqual(['G1', '2 items', '', 'Open G1']);
    expect([...rows[2].querySelectorAll('td')].map((cell) => cell.textContent)).toEqual(['G2', 'item-c', 'x', 'Open']);
  });
});

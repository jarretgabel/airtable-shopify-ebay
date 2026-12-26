import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SortableColumnLabel } from '@/components/app/SortableColumnLabel';

describe('SortableColumnLabel', () => {
  it('takes its text style from the header cell and still sorts on click', () => {
    const onClick = vi.fn();
    render(<SortableColumnLabel label="Item" onClick={onClick} ariaLabel="Sort by item" />);

    const button = screen.getByRole('button', { name: 'Sort by item' });
    expect(button).toHaveClass('[text-transform:inherit]');
    expect(button.className).not.toMatch(/text-\[\d+px\]|font-semibold/);
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

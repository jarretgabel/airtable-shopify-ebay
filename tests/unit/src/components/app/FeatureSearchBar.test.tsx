import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FeatureSearchBar } from '@/components/app/FeatureSearchBar';

describe('FeatureSearchBar', () => {
  it('toggles "comes with" chips in a fixed order', () => {
    const onIncludesChange = vi.fn();
    render(<FeatureSearchBar keywords="" onKeywordsChange={vi.fn()} includes={['remote']} onIncludesChange={onIncludesChange} />);

    expect(screen.getByRole('button', { name: 'Remote' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Box' }));
    expect(onIncludesChange).toHaveBeenLastCalledWith(['box', 'remote']);
    fireEvent.click(screen.getByRole('button', { name: 'Remote' }));
    expect(onIncludesChange).toHaveBeenLastCalledWith([]);
  });

  it('reports the match count and clears both filters', () => {
    const onKeywordsChange = vi.fn();
    const onIncludesChange = vi.fn();
    render(<FeatureSearchBar keywords="stands" onKeywordsChange={onKeywordsChange} includes={['box']} onIncludesChange={onIncludesChange} resultCount={3} />);

    expect(screen.getByText(/3 matching items/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onKeywordsChange).toHaveBeenCalledWith('');
    expect(onIncludesChange).toHaveBeenCalledWith([]);
  });

  it('shows nothing below the bar when no search is set', () => {
    render(<FeatureSearchBar keywords="" onKeywordsChange={vi.fn()} includes={[]} onIncludesChange={vi.fn()} resultCount={10} />);
    expect(screen.queryByText(/matching/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });
});

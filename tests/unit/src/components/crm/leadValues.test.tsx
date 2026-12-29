import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CrmLeadValue } from '@/services/app-api/crm';
import { LeadValue } from '@/components/crm/LeadValue';
import type { CrmLead } from '@/components/crm/leads';
import { byValue, parsePrice, priceRange, roughPrice, valueLabel } from '@/components/crm/leadValues';

afterEach(cleanup);
const lead = (id: string): CrmLead => ({
  id, open: true, sellerName: `Seller ${id}`, email: null, phone: null, location: null, zip: null, source: null, heard: null, note: null, submittedAt: '2026-12-27T12:00:00Z', gear: [],
});
const value = (id: string, over: Partial<CrmLeadValue> = {}): CrmLeadValue => ({
  submissionKey: id, low: 900, likely: 1100, high: 1400, level: 'high', unpriced: 0, items: [{ title: 'Marantz 7C', low: 900, high: 1400, explanation: 'Sought after.' }], feedback: null, ...over,
});

describe('lead values', () => {
  it('shows prices no more exactly than they are', () => {
    expect([7, 85, 1234, 15_670].map(roughPrice)).toEqual(['$7', '$85', '$1,200', '$16,000']);
    expect([priceRange(0, 40), priceRange(912, 1388), priceRange(101, 102)]).toEqual(['$0–40', '$910–1,400', '$100']);
    expect(valueLabel(value('a', { feedback: { rating: 'down', value: 1550 } }))).toBe('$1,550');
    expect(['$1,500', ' 900 ', '1.5', '0', 'lots', '9999999'].map(parsePrice)).toEqual([1500, 900, null, null, null, null]);
  });

  it('sorts by the team’s figure or the estimate, and keeps leads without one', () => {
    const values = new Map([value('b'), value('c', { likely: 5000 }), value('d', { likely: 9000, feedback: { rating: 'down', value: 100 } }), value('e', { low: null, likely: null, high: null })].map((row) => [row.submissionKey, row]));
    expect(byValue(['a', 'b', 'c', 'd', 'e'].map(lead), values).map(({ id }) => id)).toEqual(['c', 'b', 'd', 'a', 'e']);
  });

  it('says why, saves a thumbs down with a better price, and takes an answer back', async () => {
    const onAnswer = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(<LeadValue lead={lead('a')} value={value('a')} onAnswer={onAnswer} />);
    expect(screen.getByRole('button', { name: /\$900–1,400, High value/ })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Estimate is off' }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith({ rating: 'down', value: null }));
    rerender(<LeadValue lead={lead('a')} value={value('a', { feedback: { rating: 'down', value: null } })} onAnswer={onAnswer} />);
    expect(screen.getByText('Sought after.', { exact: false })).toBeVisible();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '$2,000' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save price' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Save price' }));
    await waitFor(() => expect(onAnswer).toHaveBeenLastCalledWith({ rating: 'down', value: 2000 }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Estimate is off' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Estimate is off' }));
    await waitFor(() => expect(onAnswer).toHaveBeenLastCalledWith(null));
  });

  it('is plain about what it could not price', () => {
    const none = value('a', { low: null, likely: null, high: null, level: null, unpriced: 1 });
    const { rerender } = render(<LeadValue lead={lead('a')} value={undefined} onAnswer={vi.fn()} />);
    expect(screen.getByText('No estimate yet')).toBeInTheDocument();
    rerender(<LeadValue lead={lead('a')} value={none} onAnswer={vi.fn()} />);
    expect(screen.getByRole('button', { name: /No estimate/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Estimate looks right' })).toBeNull();
    rerender(<LeadValue lead={lead('a')} value={value('a', { unpriced: 2 })} onAnswer={vi.fn()} />);
    expect(screen.getByText('+ 2 not priced')).toBeInTheDocument();
  });
});

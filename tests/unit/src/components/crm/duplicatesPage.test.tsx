import type { DuplicatePerson, DuplicatesResult } from '@contracts/crmDuplicates';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDirectory } from '@/components/crm/contactDirectory';
import { DuplicatesPage } from '@/components/crm/DuplicatesPage';
import { crmAppApi } from '@/services/app-api';
import type { BuyerRow, CrmContactRow } from '@/services/app-api/crm';

const person = (key: string, extra: Partial<DuplicatePerson> = {}): DuplicatePerson => ({
  key, contactId: key.startsWith('c:') ? key.slice(2) : null, name: 'Pat Lee', email: `${key.slice(2)}@x.co`, phone: null, location: null, types: [], soldCount: 0, boughtCount: 0, spent: 0, lastPurchase: null, ...extra,
});
const result = (people: DuplicatePerson[], extra: Partial<DuplicatesResult> = {}): DuplicatesResult => ({
  checked: { contacts: 1114, buyers: 90 }, found: { likely: people.length ? 1 : 0, possible: 0 }, groups: people.length ? [{ key: 'g', people, reasons: ['phone'], strength: 'likely' }] : [], recentMerges: [], ...extra,
});
const merged = { id: 'm1', keptId: 'one', keptName: 'Pat Lee', mergedName: 'Pat Lee (two@x.co)', mergedBy: 'ed@x.co', mergedAt: '2026-12-29T18:00:00Z' };
const open = () => render(<MemoryRouter><DuplicatesPage currentUserRole="developer" /></MemoryRouter>);
const button = (name: string | RegExp) => screen.findByRole('button', { name });

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('possible duplicates page', () => {
  it('merges into the picked contact only after confirming, then offers Undo', async () => {
    const list = vi.spyOn(crmAppApi, 'listCrmDuplicates').mockResolvedValueOnce(result([person('c:one'), person('c:two', { soldCount: 3 }), person('b:shop')]));
    const merge = vi.spyOn(crmAppApi, 'mergeCrmContacts').mockResolvedValue({ mergeIds: ['m1'] });
    open();
    expect(await screen.findByRole('radio', { name: 'Keep Pat Lee, two@x.co' })).toBeChecked();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    fireEvent.click(screen.getByRole('radio', { name: 'Keep Pat Lee, one@x.co' }));
    fireEvent.click(await button('Merge 2'));
    expect(merge).not.toHaveBeenCalled();
    list.mockResolvedValueOnce(result([], { recentMerges: [merged] }));
    fireEvent.click(await button('Merge'));
    await waitFor(() => expect(merge).toHaveBeenCalledWith('one', ['two']));
    expect(await screen.findByText('No duplicates found.')).toBeInTheDocument();

    const undo = vi.spyOn(crmAppApi, 'undoCrmMerge').mockResolvedValue();
    list.mockResolvedValueOnce(result([]));
    fireEvent.click(await button(/^Undo merging Pat Lee \(two@x.co\) into Pat Lee/));
    await waitFor(() => expect(screen.queryByText('Recently merged')).toBeNull());
    expect(undo).toHaveBeenCalledWith('m1');
  });

  it('marks people as different, and shows why a save failed', async () => {
    vi.spyOn(crmAppApi, 'listCrmDuplicates').mockResolvedValue(result([person('c:one'), person('b:shop')]));
    const mark = vi.spyOn(crmAppApi, 'markCrmPeopleDifferent').mockRejectedValue(new Error('busy'));
    open();
    expect(await button(/^Merge/)).toBeDisabled();
    expect(screen.getByText(/Only saved contacts can be merged/)).toBeInTheDocument();
    const buyer = screen.getAllByRole('listitem').find((row) => within(row).queryByText(/From orders only/) && !within(row).queryByRole('radio'));
    expect(within(buyer as HTMLElement).getByRole('link', { name: 'Open Pat Lee' })).toHaveAttribute('href', '/crm/contacts/buyer-shop');
    fireEvent.click(await button('Not the same person'));
    expect(await screen.findByRole('alert')).toHaveTextContent('busy');
    expect(mark).toHaveBeenCalledWith(['c:one', 'b:shop']);
  });

  it('says when it could not load, or is not deployed yet', async () => {
    const list = vi.spyOn(crmAppApi, 'listCrmDuplicates').mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(null);
    open();
    fireEvent.click(await button('Try again'));
    expect(await screen.findByText(/isn’t set up on this server yet/)).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });
});

it('a kept contact shows the purchases of the ones merged into it', () => {
  const contact: CrmContactRow = { id: 'one', email: 'one@x.co', mergedEmails: ['Two@x.co'], name: 'Pat Lee', location: null, itemCount: 0, openFollowUps: 0 };
  const buyer = (key: string, soldAt: string): BuyerRow => ({
    key, name: null, email: key, phone: null, shipTo: null, itemCount: 1, totalSpent: 100, lastPurchase: soldAt, items: [{ recordId: key, sku: null, title: null, price: 100, soldAt, soldVia: null, order: null }],
  });
  const directory = buildDirectory([contact], [buyer('one@x.co', '2026-01-02'), buyer('two@x.co', '2026-03-04'), buyer('else@x.co', '2026-01-01')]);
  expect(directory.map((entry) => [entry.contactId, entry.boughtCount, entry.spent, entry.lastPurchase])).toEqual([['one', 2, 200, '2026-03-04'], [null, 1, 100, '2026-01-01']]);
  expect(directory[0].buyer?.items.map((item) => item.recordId)).toEqual(['two@x.co', 'one@x.co']);
});

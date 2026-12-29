import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { replyFromDraft, searchListings, suggestListings } from '@/components/crm/answerDraft';
import { InboxPage } from '@/components/crm/InboxPage';
import type { CrmInquiry } from '@/components/crm/inbox';
import { crmAppApi } from '@/services/app-api';
import type { CrmAnswerDraft, CrmListing } from '@/services/app-api/crm';

const question: CrmInquiry = {
  id: 'q1', channel: 'ebay', status: 'open', subject: 'Krell KSA-300S', message: 'Is the remote included?', contactId: null, contactName: null, fromName: 'Pat Lee', fromEmail: null,
  fromPhone: null, itemLabel: null, dealId: null, receivedAt: '2026-12-15T10:00:00Z', resolvedAt: null,
};
const listings: CrmListing[] = [
  { source: 'shopify', id: '1', title: 'Krell KSA-300S Amplifier', brand: 'Krell' },
  { source: 'ebay', id: '2', title: 'Krell KSA-300S Amplifier', brand: 'Krell' },
  { source: 'shopify', id: '3', title: 'Marantz 2270 Receiver', brand: 'Marantz' },
];
const draft: CrmAnswerDraft = { answer: 'It is a stereo amp. [check whether the remote is included]', coverage: 'part', evidence: ['Stereo amplifier'], listingTitle: 'Krell KSA-300S Amplifier', available: true };
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

async function openDrawer(inquiry = question) {
  vi.spyOn(crmAppApi, 'listCrmInquiries').mockResolvedValue({ ready: true, inquiries: [inquiry] });
  render(<MemoryRouter><InboxPage currentUserRole="developer" currentUserName="Ed" /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: /Open question from/ }));
  click('Draft from listing');
}

beforeEach(() => { vi.spyOn(crmAppApi, 'listCrmListings').mockResolvedValue({ listings, failed: [] }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('finding the listing', () => {
  it('suggests by model, with the place it was asked first', () => {
    expect(suggestListings(listings, question).map((l) => l.id)).toEqual(['2', '1']);
    expect(suggestListings(listings, { ...question, subject: null, message: 'Do you have the manual for this?' })).toEqual([]);
    expect(searchListings(listings, 'marantz 22').map((l) => l.id)).toEqual(['3']);
  });

  it('signs eBay replies as the eBay shop', () => {
    expect(replyFromDraft(draft, 'ebay').body).toContain('High End Audio Auctions');
    expect(replyFromDraft(draft, 'email').body).toContain('Resolution AV');
  });
});

describe('draft a reply', () => {
  it('drafts from the picked listing, shows its basis, and only offers Copy for eBay', async () => {
    const ask = vi.spyOn(crmAppApi, 'draftCrmAnswer').mockResolvedValue(draft);
    await openDrawer();
    expect(await screen.findByText('Looks like')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Krell KSA-300S.*eBay/ })[0]);
    const body = await screen.findByLabelText(/^Message/);
    expect(ask).toHaveBeenCalledWith('q1', listings[1]);
    expect((body as HTMLTextAreaElement).value).toMatch(/^Hi Pat,[\s\S]*stereo amp[\s\S]*Ed\nHigh End Audio Auctions$/);
    expect(screen.getByText('Stereo amplifier')).toBeInTheDocument();
    expect(screen.getByText('check whether the remote is included')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open in email' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy text' })).toBeInTheDocument();
  });

  it('can try again after a failure, and says which shop is missing', async () => {
    vi.spyOn(crmAppApi, 'listCrmListings').mockResolvedValue({ listings, failed: ['ebay'] });
    vi.spyOn(crmAppApi, 'draftCrmAnswer').mockRejectedValueOnce(new Error('busy')).mockResolvedValueOnce(draft);
    await openDrawer({ ...question, channel: 'email', fromEmail: 'pat@example.com' });
    expect(await screen.findByText(/eBay listings could not load/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Krell/ })[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be written');
    click('Try again');
    expect((await screen.findByRole('link', { name: 'Open in email' })).getAttribute('href')).toContain('mailto:pat@example.com');
  });
});

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentPage } from '@/components/marketing/ContentPage';
import { FactsPage } from '@/components/marketing/FactsPage';
import { TopicsPage } from '@/components/marketing/TopicsPage';
import type { ContentItem, MarketingFact } from '@/services/app-api/marketing';

const api = vi.hoisted(() => ({
  listContentItems: vi.fn(), listMarketingFacts: vi.fn(), addContentItem: vi.fn(), updateContentItem: vi.fn(), addMarketingFact: vi.fn(), updateMarketingFact: vi.fn(),
}));
vi.mock('@/services/app-api', () => ({ marketingAppApi: api, crmAppApi: {}, seoAppApi: { getSeoSummary: () => Promise.resolve({ citations: { checks: [] } }) } }));

const article: ContentItem = {
  id: 'a1', title: 'Selling hi-fi', site: 'stereobuyers', stage: 'facts', questionIds: ['S8'], factIds: ['pickup'], owner: null, dueOn: null, draftUrl: null, publishedUrl: null, notes: null, updatedAt: null,
};
const fact: MarketingFact = { id: 'pickup', topic: 'Selling', question: 'Is pickup free?', answer: null, status: 'to-confirm', confirmedBy: null, confirmedOn: null };
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const show = (page: React.ReactNode) => render(<MemoryRouter>{page}</MemoryRouter>);

beforeEach(() => {
  Object.values(api).forEach((mock) => mock.mockReset());
  api.listContentItems.mockResolvedValue({ ready: true, rows: [article] });
  api.listMarketingFacts.mockResolvedValue({ ready: true, rows: [fact] });
});
afterEach(cleanup);

describe('content page', () => {
  it('moves an article on, warns about unconfirmed facts and sends only what changed', async () => {
    api.updateContentItem.mockResolvedValue({ ...article, stage: 'drafting' });
    show(<ContentPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Selling hi-fi' }));
    click('Edit article');
    expect(screen.queryByText(/not confirmed yet/)).toBeNull();
    type('Stage', 'drafting');
    expect(screen.getByText(/1 fact is not confirmed yet/)).toBeInTheDocument();
    click('Save article');
    expect(await screen.findByRole('button', { name: 'Edit article' })).toBeInTheDocument();
    expect(api.updateContentItem).toHaveBeenCalledWith('a1', { stage: 'drafting' });
    expect(screen.getByText(/1 fact is not confirmed yet/)).toBeInTheDocument();
  });

  it('sends nothing when nothing changed', async () => {
    show(<ContentPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Selling hi-fi' }));
    click('Edit article');
    click('Save article');
    expect(await screen.findByRole('button', { name: 'Edit article' })).toBeInTheDocument();
    expect(api.updateContentItem).not.toHaveBeenCalled();
  });

  it('adds an article with its facts, and keeps the form open when the save fails', async () => {
    api.addContentItem.mockRejectedValueOnce(new Error('database busy')).mockImplementation(async (input) => ({ ...input, id: 'n1', updatedAt: null }));
    show(<ContentPage />);
    await screen.findByRole('button', { name: 'Open Selling hi-fi' });
    click('+ New article');
    click('Save article');
    expect(api.addContentItem).not.toHaveBeenCalled();
    type(/^Title/, 'New one');
    fireEvent.click(screen.getByRole('checkbox', { name: /Is pickup free/ }));
    click('Save article');
    expect(await screen.findByRole('alert')).toHaveTextContent('database busy');
    click('Save article');
    expect(await screen.findByRole('button', { name: 'Open New one' })).toBeInTheDocument();
    expect(api.addContentItem).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'New one', stage: 'idea', factIds: ['pickup'] }));
  });

  it('keeps Save off when the tables do not exist', async () => {
    api.listContentItems.mockResolvedValue({ ready: false, rows: [] });
    show(<ContentPage />);
    await screen.findByText(/Starter plan/);
    click('+ New article');
    expect(screen.getByRole('button', { name: 'Save article' })).toBeDisabled();
  });
});

describe('facts page', () => {
  it('confirms a fact only with an answer', async () => {
    api.updateMarketingFact.mockResolvedValue({ ...fact, answer: 'Yes, nearby', status: 'confirmed', confirmedBy: 'Adam', confirmedOn: '2026-12-29' });
    show(<FactsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add answer: Is pickup free?' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Adam confirmed this/ }));
    click('Save fact');
    expect(screen.getByText('Add the answer before confirming it.')).toBeInTheDocument();
    expect(api.updateMarketingFact).not.toHaveBeenCalled();
    type("Adam's answer", 'Yes, nearby');
    click('Save fact');
    expect(await screen.findByText('Every fact is confirmed.')).toBeInTheDocument();
    expect(api.updateMarketingFact).toHaveBeenCalledWith('pickup', { answer: 'Yes, nearby', status: 'confirmed' });
  });

  it('adds a fact that still has to be confirmed', async () => {
    api.addMarketingFact.mockResolvedValue({ ...fact, id: 'f2', question: 'Do you repair?' });
    show(<FactsPage />);
    await screen.findByText('Is pickup free?');
    click('+ New fact');
    expect(screen.queryByRole('checkbox')).toBeNull();
    type('Topic', 'Service');
    type('Question for Adam', 'Do you repair?');
    click('Save fact');
    expect(await screen.findByRole('button', { name: 'Add answer: Do you repair?' })).toBeInTheDocument();
    expect(api.addMarketingFact).toHaveBeenCalledWith({ topic: 'Service', question: 'Do you repair?', answer: null });
  });
});

describe('topics page', () => {
  it('plans an article for a question', async () => {
    api.addContentItem.mockImplementation(async (input) => ({ ...input, id: 'n1', updatedAt: null }));
    show(<TopicsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^G17/ }));
    click('Plan an article');
    click('Save article');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.addContentItem).toHaveBeenCalledWith(expect.objectContaining({ questionIds: ['G17'], stage: 'idea' }));
    expect(screen.getByRole('button', { name: /^G17.*Article:/ })).toBeInTheDocument();
  });
});

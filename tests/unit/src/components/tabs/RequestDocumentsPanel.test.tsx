import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RequestDocumentsPanel } from '@/components/tabs/RequestDocumentsPanel';

const getRequestDocuments = vi.hoisted(() => vi.fn());
vi.mock('@/services/app-api/requestDocuments', () => ({ getRequestDocuments }));

describe('RequestDocumentsPanel', () => {
  beforeEach(() => { getRequestDocuments.mockReset(); });

  it('links to each document by its own name', async () => {
    getRequestDocuments.mockResolvedValue([{ filename: 'Audio Equipment To Sell.xlsx', contentType: 'x', bytes: 21733, url: 'https://files.example/a' }]);
    render(<RequestDocumentsPanel recordId="rec1" />);
    expect(await screen.findByRole('link', { name: 'Audio Equipment To Sell.xlsx' })).toHaveAttribute('href', 'https://files.example/a');
    expect(screen.getByText('22 KB')).toBeInTheDocument();
    expect(getRequestDocuments).toHaveBeenCalledWith('rec1');
  });

  it('shows nothing when the seller sent no documents', async () => {
    getRequestDocuments.mockResolvedValue([]);
    const { container } = render(<RequestDocumentsPanel recordId="rec1" />);
    await waitFor(() => expect(getRequestDocuments).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('says so when they cannot load', async () => {
    getRequestDocuments.mockRejectedValue(new Error('offline'));
    render(<RequestDocumentsPanel recordId="rec1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not load');
  });
});

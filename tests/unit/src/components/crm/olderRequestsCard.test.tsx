import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OlderRequestsCard } from '@/components/crm/OlderRequestsCard';

const getOlderRequests = vi.hoisted(() => vi.fn());
vi.mock('@/services/app-api/crmOlderRequests', () => ({ getOlderRequests }));

describe('OlderRequestsCard', () => {
  beforeEach(() => { getOlderRequests.mockReset(); });

  it('shows each request with its photos and documents', async () => {
    getOlderRequests.mockResolvedValue([{ id: 'rec1', sentAt: '2025-03-01T12:00:00Z', notes: 'Two owners', gear: [{ name: 'McIntosh MC275', condition: 'Good', notes: null, files: [
      { filename: 'a.jpg', isPhoto: true, url: 'https://files.example/a' }, { filename: 'list.pdf', isPhoto: false, url: 'https://files.example/list' },
    ] }] }]);
    render(<OlderRequestsCard contactId="c1" />);
    expect(await screen.findByRole('heading', { name: 'Older quote requests (1)' })).toBeInTheDocument();
    expect(screen.getByText(/2 files/)).toBeInTheDocument();
    expect(screen.getByAltText('McIntosh MC275, photo 1')).toHaveAttribute('src', 'https://files.example/a');
    expect(screen.getByText('list.pdf')).toHaveAttribute('href', 'https://files.example/list');
  });

  it('shows nothing when there are none', async () => {
    getOlderRequests.mockResolvedValue([]);
    const { container } = render(<OlderRequestsCard contactId="c1" />);
    await waitFor(() => expect(getOlderRequests).toHaveBeenCalledWith('c1'));
    expect(container).toBeEmptyDOMElement();
  });

  it('says so when they cannot load', async () => {
    getOlderRequests.mockRejectedValue(new Error('offline'));
    render(<OlderRequestsCard contactId="c1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not load');
  });
});

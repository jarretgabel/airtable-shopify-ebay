import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusChangeCard } from '@/components/assistant/StatusChangeCard';

vi.mock('@/services/assistantStatusChange', () => ({ applyAssistantStatusChange: vi.fn() }));

import { applyAssistantStatusChange } from '@/services/assistantStatusChange';

const change = { recordId: 'recAAAAAAAAAAAA', itemTitle: 'McIntosh MC275', sku: '11839', from: 'Testing In Progress', to: 'Photography In Progress' } as const;

describe('StatusChangeCard', () => {
  beforeEach(() => {
    vi.mocked(applyAssistantStatusChange).mockReset();
  });

  it('moves the item only when Move is pressed', async () => {
    vi.mocked(applyAssistantStatusChange).mockResolvedValue({ path: '/photography/recAAAAAAAAAAAA' });
    const onDone = vi.fn();
    render(<StatusChangeCard change={change} onDone={onDone} onCancel={vi.fn()} />);

    expect(screen.getByText('Move to Photography In Progress?')).toBeInTheDocument();
    expect(screen.getByText('McIntosh MC275 (SKU 11839)')).toBeInTheDocument();
    expect(applyAssistantStatusChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Move item' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(expect.stringContaining('Moved McIntosh MC275 (SKU 11839) to Photography In Progress.')));
    expect(applyAssistantStatusChange).toHaveBeenCalledWith(change, expect.any(String));
  });

  it('cancels without moving, and shows why a move failed', async () => {
    const onCancel = vi.fn();
    vi.mocked(applyAssistantStatusChange).mockImplementation(async () => { throw new Error('This item is now in Shipped, not Testing In Progress. Ask again to change it.'); });
    render(<StatusChangeCard change={change} onDone={vi.fn()} onCancel={onCancel} />);

    fireEvent.click(screen.getByRole('button', { name: 'Move item' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('now in Shipped');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('flags statuses normally set by Shopify, eBay or shipping', () => {
    render(<StatusChangeCard change={{ ...change, to: 'Shipped' }} onDone={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText(/normally set by Shopify, eBay/)).toBeInTheDocument();
  });
});

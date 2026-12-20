import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IssueUpdateCard } from '@/components/assistant/IssueUpdateCard';
import type { AssistantIssueUpdate } from '@contracts/issueUpdate';

vi.mock('@/services/assistantIssueUpdate', () => ({ applyAssistantIssueUpdate: vi.fn() }));

import { applyAssistantIssueUpdate } from '@/services/assistantIssueUpdate';

const resolve: AssistantIssueUpdate = { issueId: 12, issueTitle: 'Photos page freezes', status: { from: 'in_progress', to: 'resolved' }, priority: { from: 'normal', to: 'low' }, resolutionNote: 'Fixed the loader.' };

describe('IssueUpdateCard', () => {
  beforeEach(() => {
    vi.mocked(applyAssistantIssueUpdate).mockReset();
  });

  it('saves only when Save is pressed, with the edited note', async () => {
    vi.mocked(applyAssistantIssueUpdate).mockResolvedValue();
    const onDone = vi.fn();
    render(<IssueUpdateCard update={resolve} onDone={onDone} onCancel={vi.fn()} />);

    expect(screen.getByText('Update issue #12?')).toBeInTheDocument();
    expect(screen.getByText('Status: In progress → Resolved')).toBeInTheDocument();
    expect(screen.getByText('Priority: normal → low')).toBeInTheDocument();
    expect(applyAssistantIssueUpdate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Resolution note/), { target: { value: 'Fixed the image loader.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('Changed issue #12 status to Resolved and priority to low. [Open Issues](/issues)'));
    expect(applyAssistantIssueUpdate).toHaveBeenCalledWith(resolve, 'Fixed the image loader.');
  });

  it('will not save a resolve without a note', () => {
    render(<IssueUpdateCard update={resolve} onDone={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Resolution note \(required\)/), { target: { value: ' ' } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('shows no note field for a priority-only change, and reports why a save failed', async () => {
    const onCancel = vi.fn();
    vi.mocked(applyAssistantIssueUpdate).mockRejectedValue(new Error('Issue #12 now has high priority, not normal. Ask again to change it.'));
    render(<IssueUpdateCard update={{ issueId: 12, issueTitle: 'Photos page freezes', priority: { from: 'normal', to: 'urgent' } }} onDone={vi.fn()} onCancel={onCancel} />);
    expect(screen.queryByLabelText(/Resolution note/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('now has high priority');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });
});

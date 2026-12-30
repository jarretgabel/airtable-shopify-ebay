import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { WorkflowStatusControl } from '@/components/tabs/WorkflowStatusControl';

function renderInForm(saveWithStatus = vi.fn().mockResolvedValue(true)) {
  const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
  render(
    <MemoryRouter initialEntries={['/testing/rec1']}>
      <form onSubmit={onSubmit}>
        <WorkflowStatusControl
          recordId="rec1"
          currentStatus="Testing In Progress"
          getForwardWarnings={() => []}
          saveWithStatus={saveWithStatus}
        />
      </form>
    </MemoryRouter>,
  );
  return { onSubmit, saveWithStatus };
}

const select = () => screen.getByLabelText('Workflow Status');
const saveButton = () => screen.getByRole('button', { name: 'Save & Move' });

describe('WorkflowStatusControl', () => {
  it('only marks the pick until the button is pressed', () => {
    const { saveWithStatus } = renderInForm();
    expect(saveButton()).toBeDisabled();

    fireEvent.change(select(), { target: { value: 'Photography In Progress' } });

    expect(saveButton()).toBeEnabled();
    expect(screen.getByText('Not moved yet. Press Save & Move.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(saveWithStatus).not.toHaveBeenCalled();
  });

  it('saves after confirming, without submitting the form around it', async () => {
    const { onSubmit, saveWithStatus } = renderInForm();
    fireEvent.change(select(), { target: { value: 'Photography In Progress' } });
    fireEvent.click(saveButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Move item' }));

    await waitFor(() => expect(saveWithStatus).toHaveBeenCalledWith('Photography In Progress'));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows the real status again when cancelled', async () => {
    const { saveWithStatus } = renderInForm();
    fireEvent.change(select(), { target: { value: 'Photography In Progress' } });
    fireEvent.click(saveButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(select()).toHaveValue('Testing In Progress'));
    expect(saveWithStatus).not.toHaveBeenCalled();
  });
});

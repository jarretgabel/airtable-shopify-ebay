import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IntakeApiTestSection } from '@/components/intake-api-test/IntakeApiTestSection';

const { submitIntakeTestMock } = vi.hoisted(() => ({ submitIntakeTestMock: vi.fn() }));
vi.mock('@/services/app-api/intake', () => ({ submitIntakeTest: submitIntakeTestMock }));

function renderSection() {
  return render(<MemoryRouter><IntakeApiTestSection /></MemoryRouter>);
}

describe('IntakeApiTestSection', () => {
  beforeEach(() => {
    submitIntakeTestMock.mockReset();
  });

  it('previews the mapping without saving and shows the workflow fields', async () => {
    submitIntakeTestMock.mockResolvedValue({
      dryRun: true,
      formId: 'intake-api',
      submissionId: 'api-123',
      ignoredFields: [],
      preview: [{ submissionId: 'api-123-slot1', airtableFields: { Make: 'Test Brand', 'Workflow Status': 'Pending Review' }, imageUrls: [] }],
      items: [],
    });
    renderSection();

    fireEvent.click(screen.getByRole('button', { name: 'Preview mapping' }));

    await waitFor(() => expect(screen.getByText('Preview only, nothing saved')).toBeTruthy());
    expect(submitIntakeTestMock).toHaveBeenCalledWith(
      { fields: expect.objectContaining({ brand243: 'Test Brand', model244: 'Test Model' }) },
      true,
    );
    expect(screen.getByText('Pending Review')).toBeTruthy();
    expect(screen.queryByText('Open in Pending Review')).toBeNull();
  });

  it('saves to the workflow and links to the pending review group', async () => {
    submitIntakeTestMock.mockResolvedValue({
      dryRun: false,
      formId: 'intake-api',
      submissionId: 'api-123',
      ignoredFields: [],
      preview: [{ submissionId: 'api-123-slot1', airtableFields: { Make: 'Test Brand' }, imageUrls: [] }],
      items: [{ recordId: 'rec1', submissionId: 'api-123-slot1', action: 'created', imageCount: 0 }],
    });
    renderSection();

    fireEvent.click(screen.getByRole('button', { name: 'Save to workflow' }));

    const link = await screen.findByRole('link', { name: 'Open in Pending Review' });
    expect(link.getAttribute('href')).toBe('/parking-lot/group/api-123');
    expect(submitIntakeTestMock).toHaveBeenCalledWith(expect.anything(), false);
  });

  it('shows the API error message', async () => {
    submitIntakeTestMock.mockRejectedValue(new Error('At least one item needs a brand or model.'));
    renderSection();

    fireEvent.click(screen.getByRole('button', { name: 'Preview mapping' }));

    expect((await screen.findByRole('alert')).textContent).toContain('At least one item needs a brand or model.');
  });

  it('adds items up to the 10 JotForm slots', () => {
    renderSection();
    const addButton = screen.getByRole('button', { name: /Add item/ });
    for (let index = 0; index < 12; index += 1) fireEvent.click(addButton);
    expect(screen.getByRole('button', { name: 'Add item (10/10)' }).hasAttribute('disabled')).toBe(true);
  });
});

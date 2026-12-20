import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Issue, IssueDetail, IssueListResponse } from '@/services/app-api/issues';

const api = vi.hoisted(() => ({
  listIssues: vi.fn(),
  createIssue: vi.fn(),
  getIssue: vi.fn(),
  updateIssue: vi.fn(),
  addIssueComment: vi.fn(),
  addIssueImage: vi.fn(),
  removeIssueImage: vi.fn(),
}));
vi.mock('@/services/app-api', () => ({ issuesAppApi: api }));

import { IssuesTab } from '@/components/IssuesTab';

const me = { name: 'Dev', email: 'dev@x.com' };
const issue: Issue = {
  id: 5, kind: 'bug', title: 'Grid breaks', description: '', priority: 'normal', status: 'open', site: 'stereo_buyers', area: null, pageUrl: null,
  source: 'app', submittedBy: me, assignedTo: null, resolvedBy: null, resolvedAt: null, resolutionNote: null,
  createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', imageCount: 0,
};
const listResponse: IssueListResponse = {
  issues: [issue], people: [], me,
  summary: { open: 1, inProgress: 0, blocked: 0, resolvedLast7Days: 0, total: 1, openByAssignee: [] },
};

describe('IssuesTab site field', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listIssues.mockResolvedValue(listResponse);
    api.createIssue.mockResolvedValue({ issue: { ...issue, id: 6 } });
  });

  it('shows the site in the list and filters by it', async () => {
    render(<IssuesTab />);
    const row = (await screen.findByRole('button', { name: 'Grid breaks' })).closest('tr') as HTMLElement;
    expect(within(row).getByText('Stereo Buyers')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'Site' }), { target: { value: 'rav' } });
    await waitFor(() => expect(api.listIssues).toHaveBeenLastCalledWith(expect.objectContaining({ site: 'rav' })));
  });

  it('requires a site before a new issue can be submitted, then sends it', async () => {
    render(<IssuesTab />);
    fireEvent.click(await screen.findByRole('button', { name: 'New issue' }));
    const form = screen.getByRole('button', { name: 'Submit' }).closest('form') as HTMLElement;
    const siteSelect = within(form).getByRole('combobox', { name: 'Site' }) as HTMLSelectElement;

    fireEvent.change(within(form).getByRole('textbox', { name: 'Title' }), { target: { value: 'Add sameAs links' } });
    expect(siteSelect.value).toBe('');
    expect(siteSelect).toBeRequired();
    expect(within(form).getByRole('button', { name: 'Submit' })).toBeDisabled();

    fireEvent.change(siteSelect, { target: { value: 'stereo_buyers' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(api.createIssue).toHaveBeenCalledWith(expect.objectContaining({ title: 'Add sameAs links', site: 'stereo_buyers' })));
  });
});

describe('IssuesTab screenshots', () => {
  const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'image.png', { type: 'image/png' });
  const detail = (images: IssueDetail['images']): IssueDetail => ({ ...issue, comments: [], events: [], images });
  const image = (id: number, canRemove: boolean) => ({ id, filename: `shot-${id}.png`, url: `https://media.test/${id}.png`, uploadedBy: me, createdAt: issue.createdAt, canRemove });

  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
    api.listIssues.mockResolvedValue(listResponse);
    api.createIssue.mockResolvedValue({ issue: { ...issue, id: 6 } });
  });

  it('takes a pasted image on the new-issue form and uploads it with the issue', async () => {
    api.addIssueImage.mockResolvedValue({ issue: detail([]) });
    render(<IssuesTab />);
    fireEvent.click(await screen.findByRole('button', { name: 'New issue' }));
    const form = screen.getByRole('button', { name: 'Submit' }).closest('form') as HTMLElement;
    const title = within(form).getByRole('textbox', { name: 'Title' });

    fireEvent.paste(title, { clipboardData: { files: [png()] } });
    expect(await within(form).findByRole('button', { name: /^Remove pasted-.*\.png$/ })).toBeInTheDocument();

    fireEvent.change(title, { target: { value: 'Grid breaks on paste' } });
    fireEvent.change(within(form).getByRole('combobox', { name: 'Site' }), { target: { value: 'rav' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(api.addIssueImage).toHaveBeenCalledWith(6, expect.objectContaining({ filename: expect.stringMatching(/^pasted-.*\.png$/) })));
  });

  it('uploads an image dropped on the issue detail', async () => {
    api.getIssue.mockResolvedValue({ issue: detail([]) });
    api.addIssueImage.mockResolvedValue({ issue: detail([image(1, true)]) });
    render(<IssuesTab />);
    fireEvent.click(await screen.findByRole('button', { name: 'Grid breaks' }));
    const zone = await screen.findByLabelText('Add screenshots: choose files, paste or drop images');

    fireEvent.drop(zone, { dataTransfer: { files: [new File([new Uint8Array(4)], 'drop.png', { type: 'image/png' })], types: ['Files'] } });
    await waitFor(() => expect(api.addIssueImage).toHaveBeenCalledWith(5, expect.objectContaining({ filename: 'drop.png' })));
    expect(await screen.findByRole('img', { name: 'shot-1.png' })).toBeInTheDocument();
  });

  it('shows Remove only where the server allows it, and removes after confirming', async () => {
    api.getIssue.mockResolvedValue({ issue: detail([image(1, true), image(2, false)]) });
    api.removeIssueImage.mockResolvedValue({ issue: detail([image(2, false)]) });
    render(<IssuesTab />);
    fireEvent.click(await screen.findByRole('button', { name: 'Grid breaks' }));

    const remove = await screen.findByRole('button', { name: 'Remove shot-1.png' });
    expect(screen.queryByRole('button', { name: 'Remove shot-2.png' })).not.toBeInTheDocument();
    fireEvent.click(remove);
    expect(api.removeIssueImage).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(api.removeIssueImage).toHaveBeenCalledWith(5, 1));
    await waitFor(() => expect(screen.queryByRole('img', { name: 'shot-1.png' })).not.toBeInTheDocument());
  });
});

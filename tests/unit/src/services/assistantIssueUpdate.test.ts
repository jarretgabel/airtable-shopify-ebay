import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyAssistantIssueUpdate } from '@/services/assistantIssueUpdate';

vi.mock('@/services/app-api', () => ({ issuesAppApi: { getIssue: vi.fn(), updateIssue: vi.fn() } }));

import { issuesAppApi } from '@/services/app-api';

const current = (status: string, priority: string) => ({ issue: { id: 12, status, priority } }) as unknown as Awaited<ReturnType<typeof issuesAppApi.getIssue>>;

describe('applyAssistantIssueUpdate', () => {
  beforeEach(() => {
    vi.mocked(issuesAppApi.getIssue).mockReset();
    vi.mocked(issuesAppApi.updateIssue).mockReset();
  });

  it('saves through the Issues route with the note when resolving', async () => {
    vi.mocked(issuesAppApi.getIssue).mockResolvedValue(current('open', 'normal'));
    await applyAssistantIssueUpdate({ issueId: 12, issueTitle: 'x', status: { from: 'open', to: 'resolved' } }, '  Fixed. ');
    expect(issuesAppApi.updateIssue).toHaveBeenCalledWith(12, { status: 'resolved', resolutionNote: 'Fixed.' });
  });

  it('sends no note or status for a priority-only change', async () => {
    vi.mocked(issuesAppApi.getIssue).mockResolvedValue(current('open', 'normal'));
    await applyAssistantIssueUpdate({ issueId: 12, issueTitle: 'x', priority: { from: 'normal', to: 'high' } }, 'ignored');
    expect(issuesAppApi.updateIssue).toHaveBeenCalledWith(12, { priority: 'high' });
  });

  it('refuses if the issue changed since the assistant looked', async () => {
    vi.mocked(issuesAppApi.getIssue).mockResolvedValue(current('blocked', 'normal'));
    await expect(applyAssistantIssueUpdate({ issueId: 12, issueTitle: 'x', status: { from: 'open', to: 'in_progress' } }, '')).rejects.toThrow('is now Blocked, not Open');
    expect(issuesAppApi.updateIssue).not.toHaveBeenCalled();
  });
});

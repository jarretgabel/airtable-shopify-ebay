import { useEffect, useState } from 'react';
import { issuesAppApi } from '@/services/app-api';
import type { IssueDetail, IssueImage } from '@/services/app-api/issues';
import { useConfirmationDialog } from '@/hooks/useConfirmationDialog';
import { useImageDropPaste } from '@/hooks/useImageDropPaste';
import { addScreenshots, fileToBase64 } from '@/services/issueScreenshots';

/** Loads one issue and runs status/assignee/priority/note/comment/screenshot changes against it. */
export function useIssueDetail(id: number, onChanged: () => void) {
  const [detail, setDetail] = useState<IssueDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    issuesAppApi.getIssue(id).then(({ issue }) => {
      if (!active) return;
      setDetail(issue);
      setNote(issue.resolutionNote ?? '');
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load the issue.'); });
    return () => { active = false; };
  }, [id]);

  const { requestConfirmation, confirmationModal } = useConfirmationDialog();

  const run = async (action: () => Promise<{ issue: IssueDetail }>, keepError: string | null = null) => {
    setBusy(true);
    setError(keepError);
    try {
      const { issue } = await action();
      setDetail(issue);
      setNote(issue.resolutionNote ?? '');
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the change.');
    } finally {
      setBusy(false);
    }
  };

  const addImages = (incoming: File[]) => {
    const { accepted, problem } = addScreenshots(detail?.images.length ?? 0, incoming);
    if (problem) setError(problem);
    if (accepted.length === 0) return;
    void run(async () => {
      let result: { issue: IssueDetail } | null = null;
      for (const file of accepted) result = await issuesAppApi.addIssueImage(id, { filename: file.name, data: await fileToBase64(file) });
      return result as { issue: IssueDetail };
    }, problem);
  };

  const removeImage = async (image: IssueImage) => {
    const confirmed = await requestConfirmation({ title: 'Remove screenshot?', message: `${image.filename} will be deleted from this issue. The removal is noted in the history.`, confirmLabel: 'Remove', tone: 'danger' });
    if (confirmed) void run(() => issuesAppApi.removeIssueImage(id, image.id));
  };

  const drop = useImageDropPaste({ disabled: busy || !detail, onFiles: addImages });

  return { detail, error, note, setNote, busy, run, addImages, removeImage, drop, confirmationModal };
}

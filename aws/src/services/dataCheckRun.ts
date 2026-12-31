import type { JotFormSubmission } from '../providers/jotform/client.js';
import { mapJotFormSubmissionToWorkflowItems } from '../providers/jotform/workflowIngestMapper.js';
import { documentSourceIds, findLostDocuments, findLostPhotos, findMissingFiles, findRequestProblems, snapshotPhotos, type CheckedItem, type PhotoSnapshot, type Problem } from './dataCheck.js';

export interface DataCheckState { photos: PhotoSnapshot; reported: string[] }

export interface DataCheckDependencies {
  loadItems: () => Promise<CheckedItem[]>;
  loadSubmissions: (since: number) => Promise<JotFormSubmission[]>;
  /** Which of these submission ids have a record, trashed ones included. */
  findKnownSubmissions: (submissionIds: string[]) => Promise<Set<string>>;
  /** Which of these document links were saved. */
  findSavedDocuments: (sourceIds: string[]) => Promise<Set<string>>;
  listPhotoFiles: () => Promise<Set<string>>;
  readState: () => Promise<DataCheckState | null>;
  saveState: (state: DataCheckState) => Promise<void>;
  sendEmail: (problems: Problem[], open: number) => Promise<void>;
  now?: () => number;
}

export interface DataCheckResult { items: number; submissions: number; photos: number; firstRun: boolean; open: number; problems: Problem[] }

const LOOK_BACK_MS = 7 * 24 * 60 * 60 * 1000;

export async function runDataCheck(deps: DataCheckDependencies): Promise<DataCheckResult> {
  const now = (deps.now ?? Date.now)();
  const state = await deps.readState();
  const submissions = await deps.loadSubmissions(now - LOOK_BACK_MS);
  const items = await deps.loadItems();
  if (state && items.length === 0) throw new Error('No items came back from the database.');
  // Listed after the items are read, so a photo added in between is never called missing.
  const files = await deps.listPhotoFiles();
  const wanted = submissions.flatMap((submission) => mapJotFormSubmissionToWorkflowItems(submission).map((item) => item.submissionId));
  const known = await deps.findKnownSubmissions(wanted);

  const savedDocuments = await deps.findSavedDocuments(documentSourceIds(submissions));

  const found = [
    ...findRequestProblems(submissions, known, items, now),
    ...findLostDocuments(submissions, known, savedDocuments, now),
    ...(state ? findLostPhotos(state.photos, items, new Date(now).toISOString().slice(0, 10)) : []),
    ...findMissingFiles(items, files),
  ];
  const reported = new Set(state?.reported ?? []);
  const problems = found.filter((problem) => !reported.has(problem.id));
  const open = found.length - problems.length;
  if (problems.length > 0) await deps.sendEmail(problems, open);
  // Saved last: if the email fails, the next run compares with the same photos and reports again.
  await deps.saveState({ photos: snapshotPhotos(items), reported: found.map((problem) => problem.id) });
  return { items: items.length, submissions: submissions.length, photos: items.reduce((sum, item) => sum + item.photos.length, 0), firstRun: !state, open, problems };
}

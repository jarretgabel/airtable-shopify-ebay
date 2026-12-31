import { createHash } from 'node:crypto';
import type { AirtableRecord } from '../airtable/client.js';
import {
  createConfiguredRecord,
  getConfiguredRecords,
  updateConfiguredRecord,
} from '../../store/index.js';
import { convertHeicToJpeg, isHeicImage } from '../media/heicToJpeg.js';
import { archiveWorkflowImages } from '../media/workflowImageArchive.js';
import { getMediaStoreFromEnv } from '../media/mediaStore.js';
import { getPostgresPool } from '../../db/pool.js';
import { saveRequestDocument } from '../../db/requestDocuments.js';
import { detectSupportedImageMimeType } from '../../shared/imageFormat.js';
import { getSubmission, type JotFormSubmission } from './client.js';
import { mapJotFormSubmissionToWorkflowItems, type NormalizedJotFormWorkflowItem } from './workflowIngestMapper.js';
import { resolveUsedGearItemTitleForSave, type UsedGearItemTitleInput } from '../../shared/contracts/usedGearItemTitle.js';
import { normalizeProductImageFilename } from '../../shared/imageNaming.js';
import { HttpError } from '../../shared/errors.js';
import { logError, logInfo } from '../../shared/logging.js';
import { isEbayHostedImageCache, type EbayHostedImageCache } from '../../shared/contracts/ebayImages.js';

export interface JotFormWorkflowIngestItemResult {
  recordId: string;
  submissionId: string;
  action: 'created' | 'updated' | 'skipped';
  imageCount: number;
}

export interface JotFormWorkflowIngestResult {
  formId: string;
  submissionId: string;
  items: JotFormWorkflowIngestItemResult[];
}

export interface WorkflowImageMetadataRecord {
  attachmentId?: string;
  url: string;
  filename: string;
  alt: string;
  sortOrder: number;
  sourceStage: 'intake' | 'testing' | 'photos';
  includedInListing: boolean;
  createdAt?: string;
  updatedAt?: string;
  ebayHostedImageCache?: EbayHostedImageCache;
}

interface WorkflowIngestDependencies {
  getSubmission?: typeof getSubmission;
  getConfiguredRecords?: typeof getConfiguredRecords;
  createConfiguredRecord?: typeof createConfiguredRecord;
  updateConfiguredRecord?: typeof updateConfiguredRecord;
  archiveIntakeImagesForRecord?: (recordId: string, imageUrls: string[], submissionId: string) => Promise<Array<{ id: string; url: string; filename: string }>>;
  wait?: (ms: number) => Promise<void>;
}

// JotForm can call the webhook a second or two before its API has the answers (it returns 404 or an empty
// submission until then), and it does not call again.
// Waits total 14 s so the reply still fits API Gateway's 30 s limit.
const SUBMISSION_RETRY_DELAYS_MS = [2000, 4000, 8000];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function hasAnyAnswer(submission: JotFormSubmission | null): boolean {
  return Object.values(submission?.answers ?? {}).some(({ answer }) => (
    typeof answer === 'string' ? answer.trim().length > 0 : Object.values(answer ?? {}).some(Boolean)
  ));
}

function isSubmissionNotFound(error: unknown): error is HttpError {
  return error instanceof HttpError && error.service === 'jotform' && error.statusCode === 404;
}

function readStringField(record: AirtableRecord, fieldName: string): string {
  const value = record.fields[fieldName];
  if (typeof value === 'string') {
    return value.trim();
  }

  if (Array.isArray(value)) {
    const firstString = value.find((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
    return firstString?.trim() || '';
  }

  return '';
}

function canRefreshPendingReview(record: AirtableRecord): boolean {
  return readStringField(record, 'Workflow Status') === 'Pending Review';
}

export function parseWorkflowImageMetadata(raw: unknown): WorkflowImageMetadataRecord[] {
  if (typeof raw !== 'string' || !raw.trim()) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
      .map((entry, index): WorkflowImageMetadataRecord => {
        const sourceStage: WorkflowImageMetadataRecord['sourceStage'] = entry.sourceStage === 'intake' || entry.sourceStage === 'testing'
          ? entry.sourceStage
          : 'photos';

        return {
          attachmentId: typeof entry.attachmentId === 'string' ? entry.attachmentId.trim() : undefined,
          url: typeof entry.url === 'string' ? entry.url.trim() : '',
          filename: typeof entry.filename === 'string' ? entry.filename.trim() : `Image ${index + 1}`,
          alt: typeof entry.alt === 'string' ? entry.alt.trim() : '',
          sortOrder: typeof entry.sortOrder === 'number' ? entry.sortOrder : index + 1,
          sourceStage,
          includedInListing: typeof entry.includedInListing === 'boolean' ? entry.includedInListing : true,
          createdAt: typeof entry.createdAt === 'string' ? entry.createdAt.trim() : undefined,
          updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt.trim() : undefined,
          ebayHostedImageCache: isEbayHostedImageCache(entry.ebayHostedImageCache) ? entry.ebayHostedImageCache : undefined,
        };
      })
      .filter((entry) => entry.url.length > 0);
  } catch {
    return [];
  }
}

export function serializeWorkflowImageMetadata(records: WorkflowImageMetadataRecord[]): string {
  if (records.length === 0) {
    return '';
  }

  return JSON.stringify(records.map((record, index) => ({
    ...record,
    sortOrder: index + 1,
  })));
}

export function replaceIntakeImageMetadata(
  existingRecords: WorkflowImageMetadataRecord[],
  nextIntakeFiles: Array<{ id: string; url: string; filename: string }>,
): WorkflowImageMetadataRecord[] {
  const nowIso = new Date().toISOString();
  const nextIntakeRecords = nextIntakeFiles.map((file, index) => ({
    attachmentId: file.id,
    url: file.url,
    filename: file.filename,
    alt: '',
    sortOrder: index + 1,
    sourceStage: 'intake' as const,
    includedInListing: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  return [
    ...nextIntakeRecords,
    ...existingRecords.filter((record) => record.sourceStage !== 'intake'),
  ].map((record, index) => ({
    ...record,
    sortOrder: index + 1,
  }));
}

/**
 * Cleaned names repeat (IMG_7850 and IMG_7852 both lose their number) and storage keys come from the name,
 * so a tag made from the photo's own link keeps one photo from overwriting another. Re-runs reuse the same name.
 */
export function buildIntakeImageFilename(url: string, fallback: string): string {
  let name = fallback;
  try {
    name = decodeURIComponent(new URL(url).pathname.split('/').pop()?.trim() || fallback);
  } catch {
    // Ignore URL parsing failures and fall back.
  }

  const tag = createHash('sha256').update(url).digest('hex').slice(0, 10);
  return normalizeProductImageFilename(name).replace(/(\.[^.]+)?$/, `-${tag}$1`);
}

function readTitleInput(fields: Record<string, unknown>): UsedGearItemTitleInput {
  const record = { fields } as AirtableRecord;
  return {
    make: readStringField(record, 'Make'),
    model: readStringField(record, 'Model'),
    componentType: readStringField(record, 'Component Type'),
  };
}

/** A seller's file that isn't a photo. A web page means JotForm did not hand over the file. */
async function saveIntakeDocument(submissionId: string, sourceUrl: string, body: Buffer, contentType: string): Promise<void> {
  if (body.length === 0 || /^text\/html/i.test(contentType)) throw new Error('The link did not return a file.');
  const media = getMediaStoreFromEnv();
  if (!media) throw new Error('File storage is not configured.');
  await saveRequestDocument(getPostgresPool(), media, submissionId, { sourceUrl, body, contentType });
}

/** Null when the file isn't a photo; it is then saved with the request instead. */
async function fetchIntakePhoto(url: string, fallbackName: string, submissionId: string): Promise<{ filename: string; contentType: string; file: string } | null> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Unable to fetch remote file (${response.status})`);
  }

  const arrayBuffer = await response.arrayBuffer();
  const downloaded = Buffer.from(arrayBuffer);
  const isHeic = isHeicImage(downloaded);
  const fileBuffer = isHeic ? await convertHeicToJpeg(downloaded) : downloaded;
  const contentType = isHeic ? 'image/jpeg' : response.headers.get('content-type')?.trim() || 'application/octet-stream';
  if (!detectSupportedImageMimeType(fileBuffer)) {
    await saveIntakeDocument(submissionId, url, fileBuffer, contentType);
    return null;
  }
  const filename = buildIntakeImageFilename(url, fallbackName);

  return {
    filename,
    contentType,
    file: fileBuffer.toString('base64'),
  };
}

export async function archiveIntakeImagesForRecord(recordId: string, imageUrls: string[], submissionId: string): Promise<Array<{ id: string; url: string; filename: string }>> {
  const archivedFiles: Array<{ id: string; url: string; filename: string }> = [];

  for (const [index, imageUrl] of imageUrls.entries()) {
    try {
      const original = await fetchIntakePhoto(imageUrl, `intake-${index + 1}.jpg`, submissionId);
      if (!original) continue;
      const archiveResult = await archiveWorkflowImages({
        folderKey: recordId,
        stage: 'intake',
        original,
        processed: original,
      });
      archivedFiles.push(archiveResult.original);
    } catch (error) {
      logError('Failed to archive JotForm intake image', error, { recordId, imageUrl });
    }
  }

  return archivedFiles;
}

async function findExistingSubmissionRecords(
  listRecords: typeof getConfiguredRecords,
): Promise<Map<string, AirtableRecord>> {
  const records = await listRecords('used-gear-workflow', {
    fields: ['JotForm Submission ID', 'Workflow Status', 'Workflow Image Metadata JSON'],
  });

  const bySubmissionId = new Map<string, AirtableRecord>();
  for (const record of records) {
    const submissionId = readStringField(record, 'JotForm Submission ID');
    if (submissionId && !bySubmissionId.has(submissionId)) bySubmissionId.set(submissionId, record);
  }
  return bySubmissionId;
}

// Shared save path for every intake source (JotForm webhook, intake API): creates new rows,
// refreshes rows still in Pending Review, and skips rows that have moved on.
export interface SaveWorkflowIntakeOptions {
  // Public intake never updates rows: IDs are server-generated, so skip the lookup entirely.
  createOnly?: boolean;
}

export function createSaveWorkflowIntakeItems(dependencies: WorkflowIngestDependencies = {}) {
  const listRecords = dependencies.getConfiguredRecords ?? getConfiguredRecords;
  const createRecord = dependencies.createConfiguredRecord ?? createConfiguredRecord;
  const updateRecord = dependencies.updateConfiguredRecord ?? updateConfiguredRecord;
  const archiveImages = dependencies.archiveIntakeImagesForRecord ?? archiveIntakeImagesForRecord;

  return async function saveWorkflowIntakeItems(
    items: NormalizedJotFormWorkflowItem[],
    options: SaveWorkflowIntakeOptions = {},
  ): Promise<JotFormWorkflowIngestItemResult[]> {
    const results: JotFormWorkflowIngestItemResult[] = [];
    const photoJobs: Array<{ recordId: string; submissionId: string; imageUrls: string[]; existingMetadata: WorkflowImageMetadataRecord[] }> = [];
    const existingRecords = options.createOnly
      ? new Map<string, AirtableRecord>()
      : await findExistingSubmissionRecords(listRecords);

    // Save every item before any photo: photos are slow, and a run cut short must not lose items.
    for (const item of items) {
      const existingRecord = existingRecords.get(item.submissionId);

      if (!existingRecord) {
        const createdRecord = await createRecord('used-gear-workflow', item.airtableFields, { typecast: true });
        photoJobs.push({ recordId: createdRecord.id, submissionId: item.submissionId, imageUrls: item.imageUrls, existingMetadata: [] });
        results.push({
          recordId: createdRecord.id,
          submissionId: item.submissionId,
          action: 'created',
          imageCount: item.imageUrls.length,
        });
        continue;
      }

      if (canRefreshPendingReview(existingRecord)) {
        const updatedRecord = await updateRecord('used-gear-workflow', existingRecord.id, {
          ...item.airtableFields,
          'Item Title': resolveUsedGearItemTitleForSave({
            recordId: existingRecord.id,
            currentTitle: readStringField(existingRecord, 'Item Title'),
            current: readTitleInput(existingRecord.fields),
            next: readTitleInput(item.airtableFields),
          }),
        }, { typecast: true });
        photoJobs.push({
          recordId: updatedRecord.id,
          submissionId: item.submissionId,
          imageUrls: item.imageUrls,
          existingMetadata: parseWorkflowImageMetadata(existingRecord.fields['Workflow Image Metadata JSON']),
        });
        results.push({
          recordId: updatedRecord.id,
          submissionId: item.submissionId,
          action: 'updated',
          imageCount: item.imageUrls.length,
        });
        continue;
      }

      results.push({
        recordId: existingRecord.id,
        submissionId: item.submissionId,
        action: 'skipped',
        imageCount: item.imageUrls.length,
      });
    }

    for (const { recordId, submissionId, imageUrls, existingMetadata } of photoJobs) {
      const archivedIntakeFiles = await archiveImages(recordId, imageUrls, submissionId);
      if (archivedIntakeFiles.length === 0) continue;
      await updateRecord('used-gear-workflow', recordId, {
        'Workflow Image Metadata JSON': serializeWorkflowImageMetadata(
          replaceIntakeImageMetadata(existingMetadata, archivedIntakeFiles),
        ),
      }, { typecast: true });
    }

    return results;
  };
}

export function createIngestJotFormSubmissionWorkflow(dependencies: WorkflowIngestDependencies = {}) {
  const fetchSubmission = dependencies.getSubmission ?? getSubmission;
  const wait = dependencies.wait ?? sleep;
  const saveItems = createSaveWorkflowIntakeItems(dependencies);

  async function fetchItems(formId: string, submissionId: string) {
    let submission: JotFormSubmission | null = null;
    let notFoundError: HttpError | null = null;
    try {
      submission = await fetchSubmission(submissionId);
    } catch (error) {
      if (!isSubmissionNotFound(error)) throw error;
      notFoundError = error;
    }
    return {
      notFoundError,
      hasAnswers: hasAnyAnswer(submission),
      items: submission ? mapJotFormSubmissionToWorkflowItems({ ...submission, form_id: formId }) : [],
    };
  }

  return async function ingestJotFormSubmissionWorkflow(
    formId: string,
    submissionId: string,
  ): Promise<JotFormWorkflowIngestResult> {
    let { notFoundError, hasAnswers, items } = await fetchItems(formId, submissionId);
    for (const delayMs of SUBMISSION_RETRY_DELAYS_MS) {
      if (items.length > 0) break;
      logInfo('JotForm submission has no items yet, reading it again', {
        formId, submissionId, hasAnswers, notFound: notFoundError !== null, delayMs,
      });
      await wait(delayMs);
      ({ notFoundError, hasAnswers, items } = await fetchItems(formId, submissionId));
    }

    if (notFoundError) throw notFoundError;

    // Answers without a brand or model are a real request with no item; no answers at all means the request would be lost.
    if (items.length === 0 && !hasAnswers) {
      throw new HttpError(502, `JotForm submission ${submissionId} is still empty after ${SUBMISSION_RETRY_DELAYS_MS.length} retries.`, {
        service: 'jotform',
        code: 'JOTFORM_SUBMISSION_EMPTY',
        retryable: true,
      });
    }

    return {
      formId,
      submissionId,
      items: await saveItems(items),
    };
  };
}

// Intake API: the submission is built from posted JotForm field values instead of fetched from JotForm.
export function createIngestJotFormFieldsSubmission(dependencies: WorkflowIngestDependencies = {}) {
  const saveItems = createSaveWorkflowIntakeItems(dependencies);

  return async function ingestJotFormFieldsSubmission(
    submission: JotFormSubmission,
    options: SaveWorkflowIntakeOptions = {},
  ): Promise<JotFormWorkflowIngestResult> {
    const items = mapJotFormSubmissionToWorkflowItems(submission);
    if (items.length === 0) {
      throw new HttpError(400, 'At least one item needs a brand or model.', {
        service: 'intake',
        code: 'INTAKE_NO_ITEMS',
        retryable: false,
      });
    }

    return {
      formId: submission.form_id,
      submissionId: submission.id,
      items: await saveItems(items, options),
    };
  };
}

export async function ingestJotFormSubmissionWorkflow(
  formId: string,
  submissionId: string,
): Promise<JotFormWorkflowIngestResult> {
  return createIngestJotFormSubmissionWorkflow()(formId, submissionId);
}
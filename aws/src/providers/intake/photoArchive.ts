import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { getConfiguredRecord, updateConfiguredRecord } from '../../store/index.js';
import { detectSupportedImageMimeType } from '../../shared/imageFormat.js';
import { logError, logInfo } from '../../shared/logging.js';
import {
  buildIntakeImageFilename,
  parseWorkflowImageMetadata,
  replaceIntakeImageMetadata,
  serializeWorkflowImageMetadata,
} from '../jotform/workflowIngest.js';
import { convertHeicToJpeg, isHeicImage } from '../media/heicToJpeg.js';
import type { MediaStore } from '../media/mediaStore.js';
import { archiveWorkflowImages } from '../media/workflowImageArchive.js';
import { archiveIntakeDocuments, type IntakeDocumentJob } from './documentArchive.js';
import { getPhotoUploadStoreFromEnv, photoUploadKey } from './photoUploads.js';

export interface IntakePhotoJob {
  recordId: string;
  uploadIds: string[];
}

interface ArchiveDependencies {
  store?: MediaStore | null;
  archive?: typeof archiveWorkflowImages;
  getRecord?: typeof getConfiguredRecord;
  updateRecord?: typeof updateConfiguredRecord;
}

/**
 * Copies uploaded photos onto their items, like the JotForm webhook does. Names come from the upload ID, so a retry
 * replaces the same files. A photo that can't be read is skipped; a storage or database failure throws so AWS retries.
 */
export async function archiveIntakePhotos(jobs: IntakePhotoJob[], dependencies: ArchiveDependencies = {}): Promise<void> {
  const store = dependencies.store === undefined ? getPhotoUploadStoreFromEnv() : dependencies.store;
  if (!store) throw new Error('INTAKE_UPLOAD_BUCKET is not configured.');
  const archive = dependencies.archive ?? archiveWorkflowImages;
  const getRecord = dependencies.getRecord ?? getConfiguredRecord;
  const updateRecord = dependencies.updateRecord ?? updateConfiguredRecord;

  for (const { recordId, uploadIds } of jobs) {
    const archived: Array<{ id: string; url: string; filename: string }> = [];
    for (const [index, uploadId] of uploadIds.entries()) {
      const uploaded = await store.get(photoUploadKey(uploadId));
      let bytes = uploaded;
      if (uploaded && isHeicImage(uploaded)) {
        bytes = await convertHeicToJpeg(uploaded).catch((error: unknown) => {
          logError('Intake photo could not be converted', error, { recordId, uploadId });
          return null;
        });
      }
      const contentType = bytes && detectSupportedImageMimeType(bytes);
      if (!bytes || !contentType) {
        logError('Intake photo skipped', new Error('Missing or unreadable photo'), { code: 'INTAKE_PHOTO_SKIPPED', recordId, uploadId });
        continue;
      }

      const file = {
        filename: buildIntakeImageFilename(uploadId, `intake-${index + 1}.jpg`),
        contentType,
        file: bytes.toString('base64'),
      };
      archived.push((await archive({ folderKey: recordId, stage: 'intake', original: file, processed: file })).original);
    }
    if (archived.length === 0) continue;

    // Read the item now, not before the copying, so changes staff made meanwhile are kept.
    const record = await getRecord('used-gear-workflow', recordId);
    await updateRecord('used-gear-workflow', recordId, {
      'Workflow Image Metadata JSON': serializeWorkflowImageMetadata(
        replaceIntakeImageMetadata(parseWorkflowImageMetadata(record.fields['Workflow Image Metadata JSON']), archived),
      ),
    }, { typecast: true });
    logInfo('Saved intake photos', { recordId, photoCount: archived.length });
  }
}

export interface IntakeFileJobs {
  jobs: IntakePhotoJob[];
  documents?: IntakeDocumentJob;
}

/** Photos and documents don't hold each other up: both are tried, then a failure is thrown so AWS retries. */
export async function archiveIntakeFiles({ jobs, documents }: IntakeFileJobs): Promise<void> {
  const results = await Promise.allSettled([archiveIntakePhotos(jobs), documents ? archiveIntakeDocuments(documents) : undefined]);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
}

/** Copying many files outlives the 30-second request limit, so it runs in its own function (or in-process on the local API). */
export async function dispatchIntakeFiles(files: IntakeFileJobs): Promise<void> {
  const functionName = process.env.INTAKE_PHOTO_FUNCTION_NAME?.trim();
  if (!functionName) {
    void archiveIntakeFiles(files).catch((error: unknown) => logError('Local intake file copy failed', error));
    return;
  }
  await new LambdaClient({}).send(new InvokeCommand({
    FunctionName: functionName,
    InvocationType: 'Event',
    Payload: JSON.stringify(files),
  }));
}

import { getPostgresPool } from '../../db/pool.js';
import { saveRequestDocument } from '../../db/requestDocuments.js';
import { DOCUMENT_TYPES, documentExtension, findDocumentProblem } from '../../shared/documentFormat.js';
import { logError, logInfo } from '../../shared/logging.js';
import { getMediaStoreFromEnv, type MediaStore } from '../media/mediaStore.js';
import type { UploadedDocument } from './documentUploads.js';
import { getPhotoUploadStoreFromEnv, photoUploadKey } from './photoUploads.js';

export interface IntakeDocumentJob {
  submissionId: string;
  documents: UploadedDocument[];
}

interface ArchiveDependencies {
  uploads?: MediaStore | null;
  media?: MediaStore | null;
  save?: (media: MediaStore, submissionId: string, document: { sourceUrl: string; filename: string; body: Buffer; contentType: string }) => Promise<void>;
}

/**
 * Copies uploaded documents to the request. The upload's own key identifies each one, so a retry saves nothing twice.
 * The content is checked again because an upload link still works for a few minutes after the form is sent.
 */
export async function archiveIntakeDocuments({ submissionId, documents }: IntakeDocumentJob, dependencies: ArchiveDependencies = {}): Promise<void> {
  const uploads = dependencies.uploads === undefined ? getPhotoUploadStoreFromEnv() : dependencies.uploads;
  const media = dependencies.media === undefined ? getMediaStoreFromEnv() : dependencies.media;
  if (!uploads || !media) throw new Error('INTAKE_UPLOAD_BUCKET and MEDIA_BUCKET are required to save documents.');
  const save = dependencies.save ?? ((...args) => saveRequestDocument(getPostgresPool(), ...args));

  let saved = 0;
  for (const { id, name } of documents) {
    const body = await uploads.get(photoUploadKey(id));
    const extension = documentExtension(name);
    if (!body || !extension || findDocumentProblem(extension, body)) {
      logError('Intake document skipped', new Error('Missing or unexpected document'), { code: 'INTAKE_DOCUMENT_SKIPPED', submissionId, uploadId: id });
      continue;
    }
    await save(media, submissionId, { sourceUrl: photoUploadKey(id), filename: name, body, contentType: DOCUMENT_TYPES[extension] });
    saved += 1;
  }
  logInfo('Saved intake documents', { submissionId, documentCount: saved });
}

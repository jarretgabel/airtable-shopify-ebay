import { randomUUID } from 'node:crypto';
import { DOCUMENT_TYPES, documentExtension, findDocumentProblem, type DocumentExtension, type DocumentProblem } from '../../shared/documentFormat.js';
import { HttpError } from '../../shared/errors.js';
import type { MediaStore } from '../media/mediaStore.js';
import { UPLOAD_LINK_SECONDS, isUploadId, photoUploadKey, type PhotoUploadLink } from './photoUploads.js';

// Gear lists and other documents from the public form. They use the same private upload bucket as the photos.

export const MAX_DOCUMENTS_PER_SUBMISSION = 5;
export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;
const MAX_NAME_LENGTH = 200;

export interface DocumentUploadRequest { extension: DocumentExtension; size: number }
export interface UploadedDocument { id: string; name: string }

const PROBLEM_MESSAGES: Record<DocumentProblem, (name: string) => string> = {
  mismatch: (name) => `We couldn't open "${name}". Please save it again or remove it.`,
  locked: (name) => `"${name}" is password-protected. Please remove the password and add it again.`,
  unsafe: (name) => `"${name}" contains files we can't accept, such as programs, macros or other zips. Please remove them and add it again.`,
};

function badDocuments(message: string, code: string): HttpError {
  return new HttpError(400, message, { service: 'intake', code, retryable: false });
}

function readList(raw: unknown): Array<Record<string, unknown>> {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw badDocuments('Something went wrong with your documents. Please add them again.', 'INTAKE_DOCUMENTS_INVALID');
  if (raw.length > MAX_DOCUMENTS_PER_SUBMISSION) {
    throw badDocuments(`You can send up to ${MAX_DOCUMENTS_PER_SUBMISSION} documents.`, 'INTAKE_DOCUMENTS_TOO_MANY');
  }
  return raw.map((entry: unknown) => (entry && typeof entry === 'object' ? entry as Record<string, unknown> : {}));
}

/** The name staff will see: no folders or invisible characters, and the end (with the extension) kept when it's long. */
function cleanName(value: unknown): string {
  return typeof value === 'string' ? (value.split(/[\\/]/).pop() ?? '').replace(/\p{C}/gu, '').trim().slice(-MAX_NAME_LENGTH) : '';
}

function requireExtension(name: string): DocumentExtension {
  const extension = documentExtension(name);
  if (!extension) throw badDocuments('Documents must be PDF, Excel, CSV, Word or zip files.', 'INTAKE_DOCUMENT_TYPE');
  return extension;
}

export function parseDocumentUploadRequests(raw: unknown): DocumentUploadRequest[] {
  return readList(raw).map(({ name, size }) => {
    const extension = requireExtension(cleanName(name));
    if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0) {
      throw badDocuments('One of the documents is empty. Please choose it again.', 'INTAKE_DOCUMENTS_INVALID');
    }
    if (size > MAX_DOCUMENT_BYTES) {
      throw badDocuments(`Each document must be ${MAX_DOCUMENT_BYTES / 1024 / 1024} MB or smaller.`, 'INTAKE_DOCUMENT_TOO_LARGE');
    }
    return { extension, size };
  });
}

/** The type comes from the name, not the browser, which often reports it wrong. The browser has to send the same type back. */
export async function createDocumentUploadLinks(store: MediaStore, documents: DocumentUploadRequest[]): Promise<Array<PhotoUploadLink & { type: string }>> {
  return Promise.all(documents.map(async ({ extension, size }) => {
    const id = randomUUID();
    const type = DOCUMENT_TYPES[extension];
    return { id, type, url: await store.signedPutUrl(photoUploadKey(id), type, UPLOAD_LINK_SECONDS, size) };
  }));
}

export function parseUploadedDocuments(raw: unknown): UploadedDocument[] {
  const documents = readList(raw).map(({ id, name }) => {
    if (!isUploadId(id)) throw badDocuments('Something went wrong with your documents. Please add them again.', 'INTAKE_DOCUMENTS_INVALID');
    const cleaned = cleanName(name);
    requireExtension(cleaned);
    return { id, name: cleaned };
  });
  if (new Set(documents.map(({ id }) => id)).size !== documents.length) {
    throw badDocuments('Something went wrong with your documents. Please add them again.', 'INTAKE_DOCUMENTS_INVALID');
  }
  return documents;
}

/** Rejects the submission, before anything is saved, when a document is missing or isn't what its name says. */
export async function requireUploadedDocuments(store: MediaStore, documents: UploadedDocument[]): Promise<void> {
  // One at a time: each file is read whole, and this runs in a small function.
  for (const { id, name } of documents) {
    const bytes = await store.get(photoUploadKey(id));
    if (!bytes) throw badDocuments(`"${name}" didn't finish uploading. Please add it again.`, 'INTAKE_DOCUMENTS_MISSING');
    const problem = bytes.length > MAX_DOCUMENT_BYTES ? 'mismatch' : findDocumentProblem(requireExtension(name), bytes);
    if (problem) throw badDocuments(PROBLEM_MESSAGES[problem](name), 'INTAKE_DOCUMENT_CONTENT');
  }
}

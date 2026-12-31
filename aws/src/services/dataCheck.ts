import { mapJotFormSubmissionToWorkflowItems } from '../providers/jotform/workflowIngestMapper.js';
import { documentFilename, documentSourceId } from '../db/requestDocuments.js';
import type { JotFormSubmission } from '../providers/jotform/client.js';
import { extractWorkflowMediaKey } from '../providers/media/mediaStore.js';

/** The daily check for data that goes missing while the app keeps working (tracker #106). Pure rules; nothing here reads or writes. */

export interface CheckedPhoto { key: string; createdAt: string; stage: string }
export interface CheckedItem { recordId: string; label: string; submissionId: string; photos: CheckedPhoto[] }

/** Photos by record id, as [storage key, created at]. */
export type PhotoSnapshot = Record<string, Array<[string, string]>>;

export interface Problem {
  /** Stays the same from day to day, so a problem already emailed isn't emailed again. */
  id: string;
  kind: 'lost-request' | 'fewer-photos' | 'lost-photos' | 'missing-file' | 'lost-document';
  text: string;
  recordId?: string;
}

const REQUEST_GRACE_MS = 60 * 60 * 1000;
/** Losing this many photos, and at least half of them, is worth a look even when some are left. */
const MANY_LOST = 3;
/** Every other file type the quote form takes. */
const NOT_A_PHOTO = /\.(docx?|xlsx?|csv|rtf|html?|zip|pdf|txt|mov|mp4|mpe?g|avi|flv|mp3|wma)(\?|$)/i;

/** JotForm times are New York time without a zone. Standard time is up to an hour late in summer, which the grace period allows for. */
export function jotFormTime(createdAt: string): number {
  return Date.parse(`${createdAt.replace(' ', 'T')}-05:00`);
}

function hasAnswer(submission: JotFormSubmission): boolean {
  return Object.values(submission.answers ?? {}).some(({ answer }) => (
    typeof answer === 'string' ? answer.trim() !== '' : Object.values(answer ?? {}).some(Boolean)
  ));
}

/** Requests with no record, or whose record has fewer seller photos than were sent. `known` holds every submission id, trashed ones too. */
export function findRequestProblems(submissions: JotFormSubmission[], known: Set<string>, items: CheckedItem[], now: number): Problem[] {
  const bySubmission = new Map(items.map((item) => [item.submissionId, item]));
  return submissions.filter((submission) => submission.status !== 'DELETED' && now - jotFormTime(submission.created_at) > REQUEST_GRACE_MS).flatMap((submission): Problem[] => {
    const wanted = mapJotFormSubmissionToWorkflowItems(submission);
    const sent = `sent ${submission.created_at}`;
    if (wanted.length === 0) {
      return hasAnswer(submission) ? [] : [{ id: `lost-request:${submission.id}`, kind: 'lost-request', text: `Request ${submission.id}, ${sent}: JotForm has it with no answers` }];
    }
    return wanted.flatMap(({ submissionId, airtableFields, imageUrls }): Problem[] => {
      const name = [airtableFields.Make, airtableFields.Model].filter(Boolean).join(' ') || 'Unnamed item';
      if (!known.has(submissionId)) return [{ id: `lost-request:${submissionId}`, kind: 'lost-request', text: `${name}, request ${submission.id}, ${sent}` }];
      const item = bySubmission.get(submissionId);
      const expected = new Set(imageUrls.filter((url) => !NOT_A_PHOTO.test(url))).size;
      const arrived = item?.photos.filter((photo) => photo.stage === 'intake').length ?? 0;
      if (!item || arrived >= expected) return [];
      return [{ id: `fewer-photos:${submissionId}`, kind: 'fewer-photos', text: `${name}, ${sent}: ${arrived} of ${expected} photos`, recordId: item.recordId }];
    });
  });
}

/** Links to files that aren't photos, with the item they were sent for. */
function sentDocuments(submission: JotFormSubmission) {
  return mapJotFormSubmissionToWorkflowItems(submission).flatMap(({ submissionId, airtableFields, imageUrls }) => imageUrls.filter((url) => NOT_A_PHOTO.test(url)).map((url) => ({
    submissionId, url, sourceId: documentSourceId(url), name: [airtableFields.Make, airtableFields.Model].filter(Boolean).join(' ') || 'Unnamed item',
  })));
}

export function documentSourceIds(submissions: JotFormSubmission[]): string[] {
  return submissions.flatMap((submission) => sentDocuments(submission).map((document) => document.sourceId));
}

/** Documents that were sent but not saved. `known` as above: a request that is missing altogether is already reported. */
export function findLostDocuments(submissions: JotFormSubmission[], known: Set<string>, saved: Set<string>, now: number): Problem[] {
  return submissions.filter((submission) => submission.status !== 'DELETED' && now - jotFormTime(submission.created_at) > REQUEST_GRACE_MS)
    .flatMap((submission) => sentDocuments(submission)
      .filter(({ submissionId, sourceId }) => known.has(submissionId) && !saved.has(sourceId))
      .map(({ url, sourceId, name }): Problem => ({
        id: `lost-document:${sourceId}`, kind: 'lost-document', text: `${name}, request ${submission.id}, sent ${submission.created_at}: ${documentFilename(url)}`,
      })));
}

export function snapshotPhotos(items: CheckedItem[]): PhotoSnapshot {
  return Object.fromEntries(items.filter((item) => item.photos.length > 0).map((item) => [item.recordId, item.photos.map(({ key, createdAt }) => [key, createdAt])]));
}

/**
 * Items whose earlier photos are gone: all of them, or several and at least half. It compares the photos and not the count,
 * so photos swapped for others are caught. A renamed photo keeps its created time and isn't counted as gone.
 */
export function findLostPhotos(before: PhotoSnapshot, items: CheckedItem[], day: string): Problem[] {
  return items.flatMap((item): Problem[] => {
    const earlier = before[item.recordId];
    if (!earlier?.length) return [];
    const keys = new Set(item.photos.map((photo) => photo.key));
    const times = new Set(item.photos.map((photo) => photo.createdAt).filter(Boolean));
    const lost = earlier.filter(([key, createdAt]) => !keys.has(key) && !times.has(createdAt)).length;
    if (lost < earlier.length && (lost < MANY_LOST || lost * 2 < earlier.length)) return [];
    return [{ id: `lost-photos:${item.recordId}:${day}`, kind: 'lost-photos', text: `${item.label}: ${lost} of ${earlier.length} earlier photos are gone, ${item.photos.length} there now`, recordId: item.recordId }];
  });
}

export function findMissingFiles(items: CheckedItem[], files: Set<string>): Problem[] {
  return items.flatMap((item): Problem[] => {
    const missing = item.photos.filter((photo) => !files.has(photo.key)).length;
    return missing === 0 ? [] : [{ id: `missing-file:${item.recordId}:${missing}`, kind: 'missing-file', text: `${item.label}: ${missing} of ${item.photos.length} photo files are missing`, recordId: item.recordId }];
  });
}

const text = (value: unknown): string => {
  if (value && typeof value === 'object' && 'text' in value) return text(value.text);
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
};

/** Throws when the photo list can't be read, which must not look like "no photos". */
function parsePhotos(raw: unknown): CheckedPhoto[] {
  const source = text(raw);
  if (!source) return [];
  const entries: unknown = JSON.parse(source);
  if (!Array.isArray(entries)) throw new Error('Photo list is not a list.');
  return entries.flatMap((entry: { url?: unknown; createdAt?: unknown; sourceStage?: unknown } | null) => {
    const key = extractWorkflowMediaKey(text(entry?.url));
    return key ? [{ key, createdAt: text(entry?.createdAt), stage: text(entry?.sourceStage) }] : [];
  });
}

/** A row with recordId, sku, make, model, submissionId and photos, each as stored. */
export function toCheckedItem(row: Record<string, unknown>): CheckedItem {
  const recordId = text(row.recordId);
  const name = [text(row.make), text(row.model)].filter(Boolean).join(' ') || 'Unnamed item';
  const sku = text(row.sku);
  try {
    return { recordId, label: sku ? `${sku} ${name}` : name, submissionId: text(row.submissionId), photos: parsePhotos(row.photos) };
  } catch (error) {
    throw new Error(`Could not read the photo list of ${recordId}.`, { cause: error });
  }
}

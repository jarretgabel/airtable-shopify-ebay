import { randomUUID } from 'node:crypto';
import type { CrmEntity } from '../../db/crmHistory.js';
import { addImage, listImages } from '../../db/crmImages.js';
import type { Queryable } from '../../db/sellersSummary.js';
import { CRM_MEDIA_PREFIX, getMediaStoreFromEnv, type MediaStore } from '../../providers/media/mediaStore.js';
import { HttpError } from '../../shared/errors.js';
import { detectSupportedImageMimeType } from '../../shared/imageFormat.js';
import { badRequest, requireText } from './shared.js';

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 40 * 1024 * 1024;
/** Long enough to look through a lead or deal without the photos going blank. */
const VIEW_SECONDS = 3600;

const prefixFor = (entity: CrmEntity, id: string): string => `${CRM_MEDIA_PREFIX}${entity}s/${id}/`;

function requireMedia(): MediaStore {
  const media = getMediaStoreFromEnv();
  if (!media) throw new HttpError(503, 'Photo storage is not configured.', { service: 'crm', code: 'MEDIA_NOT_CONFIGURED', retryable: false });
  return media;
}

function requireSize(value: unknown): number {
  if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > MAX_BYTES) throw badRequest('Photos can be up to 40 MB', 'CRM_INVALID_BODY');
  return Number(value);
}

/** Customer photos: signed links only, never the public media route. */
export async function presentPhotos(db: Queryable, entity: CrmEntity, id: string) {
  const images = await listImages(db, entity, id);
  if (images.length === 0) return [];
  const media = requireMedia();
  return Promise.all(images.map(async ({ storageKey, ...image }) => ({ ...image, url: await media.signedUrl(storageKey, VIEW_SECONDS) })));
}

/** Step 1: where the browser sends the file. Straight to storage, because photos can be larger than an API request. */
export async function startPhoto(entity: CrmEntity, id: string, body: Record<string, unknown>, media: MediaStore = requireMedia()) {
  const contentType = String(body.contentType ?? '');
  const extension = EXTENSIONS[contentType];
  if (!extension) throw badRequest('Only JPEG, PNG and WebP photos are supported', 'CRM_INVALID_BODY');
  requireSize(body.sizeBytes);
  const storageKey = `${prefixFor(entity, id)}${randomUUID()}.${extension}`;
  return { storageKey, contentType, uploadUrl: await media.signedPutUrl(storageKey, contentType) };
}

/** Step 2: checks that the file arrived and is a photo, then saves it on the lead or deal. */
export async function finishPhoto(db: Queryable, entity: CrmEntity, id: string, body: Record<string, unknown>, by: string, media: MediaStore = requireMedia()): Promise<void> {
  const storageKey = requireText(body.storageKey, 'storageKey', 300);
  const prefix = prefixFor(entity, id);
  if (!storageKey.startsWith(prefix) || storageKey.slice(prefix.length).includes('/')) throw badRequest('This photo belongs to another record', 'CRM_INVALID_BODY');
  const header = await media.header(storageKey);
  const contentType = header && detectSupportedImageMimeType(header);
  if (!contentType || !EXTENSIONS[contentType]) throw badRequest('The photo did not upload, or is not a JPEG, PNG or WebP', 'CRM_INVALID_BODY');
  await addImage(db, entity, id, { storageKey, filename: requireText(body.filename, 'filename', 200), contentType, sizeBytes: requireSize(body.sizeBytes) }, by);
}

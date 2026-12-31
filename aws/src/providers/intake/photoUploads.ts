import { randomUUID } from 'node:crypto';
import { S3Client } from '@aws-sdk/client-s3';
import { HttpError } from '../../shared/errors.js';
import { detectSupportedImageMimeType } from '../../shared/imageFormat.js';
import { isHeicImage } from '../media/heicToJpeg.js';
import { createS3MediaStore, type MediaStore } from '../media/mediaStore.js';

// Seller photos from the public form. The browser uploads each one straight to a separate private bucket
// (deleted after 7 days), then sends the upload IDs with the submission. Nothing in that bucket is ever served.

export const MAX_PHOTOS_PER_ITEM = 10;
export const MAX_PHOTOS_PER_SUBMISSION = 40;
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
export const UPLOAD_LINK_SECONDS = 15 * 60;
const UPLOAD_ID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

export interface PhotoUploadRequest {
  type: string;
  size: number;
}

export interface PhotoUploadLink {
  id: string;
  url: string;
}

function badPhotos(message: string, code: string): HttpError {
  return new HttpError(400, message, { service: 'intake', code, retryable: false });
}

export function photoUploadKey(id: string): string {
  return `uploads/${id}`;
}

export function getPhotoUploadStoreFromEnv(): MediaStore | null {
  const bucket = process.env.INTAKE_UPLOAD_BUCKET?.trim();
  if (!bucket) return null;
  // Without WHEN_REQUIRED the SDK signs the checksum of an empty body into the upload link.
  return createS3MediaStore({ bucket, publicBaseUrl: '', client: new S3Client({ requestChecksumCalculation: 'WHEN_REQUIRED' }) });
}

export function parsePhotoUploadRequests(raw: unknown): PhotoUploadRequest[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw badPhotos('Please choose at least one photo.', 'INTAKE_PHOTOS_INVALID');
  }
  if (raw.length > MAX_PHOTOS_PER_SUBMISSION) {
    throw badPhotos(`You can send up to ${MAX_PHOTOS_PER_SUBMISSION} photos.`, 'INTAKE_PHOTOS_TOO_MANY');
  }

  return raw.map((entry: unknown) => {
    const { type, size } = (entry && typeof entry === 'object' ? entry : {}) as { type?: unknown; size?: unknown };
    if (typeof type !== 'string' || !ACCEPTED_TYPES.has(type)) {
      throw badPhotos('Photos must be JPG, PNG, WebP or HEIC files.', 'INTAKE_PHOTO_TYPE');
    }
    if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0) {
      throw badPhotos('One of the photos is empty. Please choose it again.', 'INTAKE_PHOTOS_INVALID');
    }
    if (size > MAX_PHOTO_BYTES) {
      throw badPhotos(`Each photo must be ${MAX_PHOTO_BYTES / 1024 / 1024} MB or smaller.`, 'INTAKE_PHOTO_TOO_LARGE');
    }
    return { type, size };
  });
}

/** One link per photo. Type and exact size are signed, so a link can't be used for a bigger or different file. */
export async function createPhotoUploadLinks(store: MediaStore, photos: PhotoUploadRequest[]): Promise<PhotoUploadLink[]> {
  return Promise.all(photos.map(async ({ type, size }) => {
    const id = randomUUID();
    return { id, url: await store.signedPutUrl(photoUploadKey(id), type, UPLOAD_LINK_SECONDS, size) };
  }));
}

export function isUploadId(value: unknown): value is string {
  return typeof value === 'string' && UPLOAD_ID_PATTERN.test(value);
}

/** Upload IDs sent for one picture field. */
export function parseUploadIds(value: unknown): string[] {
  if (value === null || value === undefined || value === '') return [];
  const ids = Array.isArray(value) ? value : [value];
  if (!ids.every(isUploadId)) {
    throw badPhotos('Something went wrong with your photos. Please add them again.', 'INTAKE_PHOTOS_INVALID');
  }
  if (ids.length > MAX_PHOTOS_PER_ITEM) {
    throw badPhotos(`You can send up to ${MAX_PHOTOS_PER_ITEM} photos per item.`, 'INTAKE_PHOTOS_TOO_MANY');
  }
  return ids;
}

/** Rejects the submission, before anything is saved, when a photo is missing or isn't really an image. */
export async function requireUploadedPhotos(store: MediaStore, ids: string[]): Promise<void> {
  if (ids.length > MAX_PHOTOS_PER_SUBMISSION) {
    throw badPhotos(`You can send up to ${MAX_PHOTOS_PER_SUBMISSION} photos.`, 'INTAKE_PHOTOS_TOO_MANY');
  }
  if (new Set(ids).size !== ids.length) {
    throw badPhotos('Something went wrong with your photos. Please add them again.', 'INTAKE_PHOTOS_INVALID');
  }

  const headers = await Promise.all(ids.map((id) => store.header(photoUploadKey(id))));
  if (headers.some((bytes) => !bytes)) {
    throw badPhotos("Some photos didn't finish uploading. Please add them again.", 'INTAKE_PHOTOS_MISSING');
  }
  if (headers.some((bytes) => bytes && !isHeicImage(bytes) && !detectSupportedImageMimeType(bytes))) {
    throw badPhotos('One of the files is not a photo we can open. Please remove it and try again.', 'INTAKE_PHOTO_TYPE');
  }
}

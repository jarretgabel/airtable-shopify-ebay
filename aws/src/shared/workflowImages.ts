import { isHostedWorkflowImageUrl } from './contracts/listingImageUrls.js';

type WorkflowImageSourceStage = 'intake' | 'testing' | 'photos';

interface WorkflowImageRecord {
  url: string;
  filename: string;
  alt: string;
  sortOrder: number;
  sourceStage: WorkflowImageSourceStage;
  includedInListing: boolean;
}

function normalizeString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeSortOrder(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.floor(value);
  if (typeof value === 'string') {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallback;
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
    if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value === 1) return true;
    if (value === 0) return false;
  }
  return fallback;
}

function normalizeStage(value: unknown): WorkflowImageSourceStage {
  if (value === 'intake') return 'intake';
  if (value === 'testing') return 'testing';
  return 'photos';
}

function extractFilenameStem(filename: string): string {
  return filename.trim().replace(/\.[^.]+$/, '');
}

function buildFilename(url: string, fallback: string): string {
  const trimmedFallback = fallback.trim();
  if (trimmedFallback) return trimmedFallback;

  const urlPart = url.split('/').pop()?.trim() ?? '';
  return urlPart || 'Image';
}

function isLegacyWorkflowAltText(alt: string): boolean {
  const normalized = alt.trim().toLowerCase();
  if (!normalized) return true;

  const markers = [
    'intake',
    'testing',
    'photos',
    'photo',
    'original',
    'processed',
    'workflow',
  ];
  const markerCount = markers.reduce((count, marker) => count + (normalized.includes(marker) ? 1 : 0), 0);

  if (/\brec[a-z0-9]{8,}\b/i.test(normalized)) {
    return true;
  }

  if (markerCount >= 2) {
    return true;
  }

  if (markerCount >= 1 && /\b\d+\b/.test(normalized)) {
    return true;
  }

  return false;
}

function normalizeAltComparisonKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatWorkflowAltToken(token: string): string {
  if (/^[a-z]{1,4}\d{2,5}$/i.test(token)) {
    const prefix = token.match(/^[a-z]+/i)?.[0] ?? '';
    const suffix = token.slice(prefix.length);
    return `${prefix.toUpperCase()}${suffix}`;
  }

  return `${token.slice(0, 1).toUpperCase()}${token.slice(1)}`;
}

function buildWorkflowAltFromFilename(filename: string, url: string): string {
  const stem = extractFilenameStem(filename) || extractFilenameStem(url.split('/').pop() ?? '');
  if (!stem) return '';

  const rawTokens = stem
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .map((token) => token.trim())
    .filter(Boolean)
    .filter((token) => !/^rec[a-z0-9]{8,}$/.test(token));

  if (rawTokens.length === 0) {
    return '';
  }

  return stripWorkflowAltNoise(rawTokens.slice(0, 10).map((token) => formatWorkflowAltToken(token)).join(' '));
}

const WORKFLOW_ALT_NOISE_TOKENS = new Set(['processed', 'workflow', 'intake', 'testing', 'photos']);

// Pipeline stage words in generated or legacy alt text are file-handling noise, not a description.
function stripWorkflowAltNoise(alt: string): string {
  return alt.split(/\s+/).filter((token) => token && !WORKFLOW_ALT_NOISE_TOKENS.has(token.toLowerCase())).join(' ');
}

function resolveWorkflowAltText(rawAlt: string, filename: string, url: string): string {
  const fallbackAlt = buildWorkflowAltFromFilename(filename, url);
  if (!rawAlt) {
    return fallbackAlt;
  }

  if (isLegacyWorkflowAltText(rawAlt)) {
    return fallbackAlt || stripWorkflowAltNoise(rawAlt);
  }

  const fallbackWordCount = fallbackAlt.split(/\s+/).filter(Boolean).length;
  const rawWordCount = rawAlt.split(/\s+/).filter(Boolean).length;
  if (
    fallbackAlt
    && rawWordCount <= 2
    && fallbackWordCount >= 4
    && normalizeAltComparisonKey(rawAlt) !== normalizeAltComparisonKey(fallbackAlt)
  ) {
    return fallbackAlt;
  }

  return rawAlt;
}

function normalizeRecord(value: unknown, fallbackOrder: number): WorkflowImageRecord | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const url =
    normalizeString(record.url) ||
    normalizeString(record.src) ||
    normalizeString(record.originalSource) ||
    normalizeString(record.original_source);
  if (!url) return null;
  const filename = buildFilename(url, normalizeString(record.filename) || normalizeString(record.name));
  const rawAlt = normalizeString(record.alt) || normalizeString(record.altText) || normalizeString(record.alt_text);

  return {
    url,
    filename,
    alt: resolveWorkflowAltText(rawAlt, filename, url),
    sortOrder: normalizeSortOrder(record.sortOrder ?? record.sort_order ?? record.position, fallbackOrder),
    sourceStage: normalizeStage(record.sourceStage ?? record.source_stage),
    includedInListing: normalizeBoolean(
      record.includedInListing
      ?? record.included_in_listing
      ?? record.includeInListing
      ?? record.include_in_listing
      ?? record.included
      ?? record.isIncluded,
      true,
    ),
  };
}

function parseRawInput(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        const nested = obj.records ?? obj.images ?? obj.items ?? obj.data;
        if (Array.isArray(nested)) return nested;
        return [parsed];
      }
    } catch {
      // fall through
    }
    return [];
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const nested = obj.records ?? obj.images ?? obj.items ?? obj.data;
    if (Array.isArray(nested)) return nested;
    return [raw];
  }
  return [];
}

export function parseWorkflowImageMetadata(raw: unknown): WorkflowImageRecord[] {
  return parseRawInput(raw)
    .map((item, index) => normalizeRecord(item, index + 1))
    .filter((record): record is WorkflowImageRecord => record !== null);
}

export function getIncludedWorkflowImages(records: WorkflowImageRecord[]): WorkflowImageRecord[] {
  return records
    .filter((record) => record.includedInListing)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function isProcessedWorkflowImage(filename: string, url?: string): boolean {
  const sample = `${filename} ${url ?? ''}`.toLowerCase();
  if (/(^|[-_.\s])original([-_.\s]|$)/.test(sample)) return false;
  return /(^|[-_])processed([-_.\s]|$)/.test(sample);
}

function normalizeWorkflowImageIdentity(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^a-z0-9]+/g, '');
}

function getWorkflowImageBaseIdentity(filename: string): string {
  return normalizeWorkflowImageIdentity(filename.replace(/[-_]processed(?=\.[^.]+$|$)/i, ''));
}

export function getListingWorkflowImages(records: WorkflowImageRecord[]): WorkflowImageRecord[] {
  const explicitlyProcessedRecords = records.filter((record) => (
    isProcessedWorkflowImage(record.filename, record.url)
  ));
  const processedBaseIdentities = new Set(
    explicitlyProcessedRecords.map((record) => getWorkflowImageBaseIdentity(record.filename)),
  );
  const selectableRecords = records.filter((record) => {
    if (isProcessedWorkflowImage(record.filename, record.url)) return true;
    if (record.sourceStage !== 'photos' || /(^|[-_.\s])original([-_.\s]|$)/i.test(record.filename)) return false;
    return !processedBaseIdentities.has(getWorkflowImageBaseIdentity(record.filename));
  });

  return selectableRecords.length > 0 ? selectableRecords : records;
}

/**
 * Images a listing publishes, the same for Shopify and eBay: included, non-intake, finished photos only
 * (processed copies, plus photos-stage shots that are not originals and have no processed copy), in sort order.
 */
export function getPublishableWorkflowImages(records: WorkflowImageRecord[]): WorkflowImageRecord[] {
  return getIncludedWorkflowImages(getListingWorkflowImages(records.filter((record) => record.sourceStage !== 'intake')));
}

const ORIGINAL_FILENAME = /(^|[-_.\s])original([-_.\s]|$)/i;

/**
 * How a record's listing photos stand (scripts/report-photo-coverage.ts buckets):
 *   publishable      at least one included, finished (processed or non-original photos-stage) S3 photo
 *   unfinished-only  publishes, but only testing-stage shots or originals (the publish rule's fallback)
 *   none-included    has non-intake S3 photos, none marked for the listing
 *   intake-only      only intake photos (never published)
 *   no-s3-images     image metadata exists but no link is on S3
 *   no-images        no image metadata at all
 */
export type ListingPhotoBucket = 'publishable' | 'unfinished-only' | 'none-included' | 'intake-only' | 'no-s3-images' | 'no-images';

export interface ListingPhotoCoverage {
  bucket: ListingPhotoBucket;
  images: number;
  s3Images: number;
  publishable: number;
  finished: number;
}

export function classifyListingPhotos(rawMetadata: unknown): ListingPhotoCoverage {
  const all = parseWorkflowImageMetadata(rawMetadata);
  const hosted = all.filter((image) => isHostedWorkflowImageUrl(image.url));
  const nonIntake = hosted.filter((image) => image.sourceStage !== 'intake');
  const publishable = getPublishableWorkflowImages(hosted);
  const finished = publishable.filter((image) => isProcessedWorkflowImage(image.filename, image.url)
    || (image.sourceStage === 'photos' && !ORIGINAL_FILENAME.test(image.filename)));
  let bucket: ListingPhotoBucket;
  if (all.length === 0) bucket = 'no-images';
  else if (hosted.length === 0) bucket = 'no-s3-images';
  else if (nonIntake.length === 0) bucket = 'intake-only';
  else if (publishable.length === 0) bucket = 'none-included';
  else if (finished.length === 0) bucket = 'unfinished-only';
  else bucket = 'publishable';
  return { bucket, images: all.length, s3Images: hosted.length, publishable: publishable.length, finished: finished.length };
}

/** The image metadata on a record or a publish draft, under any of the names it is stored as. */
export function readWorkflowImageMetadataField(fields: Record<string, unknown>): unknown {
  return fields['Workflow Image Metadata JSON']
    ?? fields['Workflow Image Metadata']
    ?? fields.workflow_image_metadata_json
    ?? fields.workflow_image_metadata;
}

const UNFINISHED_PHOTO_REASONS: Record<Exclude<ListingPhotoBucket, 'publishable'>, string> = {
  'unfinished-only': 'Only testing-stage shots or original photos would be published. No finished photo is included.',
  'none-included': 'No photo is marked for the listing, so it would publish with no photos.',
  'intake-only': 'The only photos are intake photos, which are never published, so it would publish with no photos.',
  'no-s3-images': 'None of its photos are stored in S3, so it would publish with no photos.',
  'no-images': 'It has no photos, so it would publish with no photos.',
};

/** Warn, don't block (#50): why a Shopify or eBay publish would go out without a finished photo, or null when it has one. */
export function getUnfinishedListingPhotoReason(fields: Record<string, unknown>): string | null {
  const { bucket } = classifyListingPhotos(readWorkflowImageMetadataField(fields));
  return bucket === 'publishable' ? null : UNFINISHED_PHOTO_REASONS[bucket];
}

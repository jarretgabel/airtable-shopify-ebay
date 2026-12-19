import { isEbayHostedImageCache, type EbayHostedImageCache } from '@contracts/ebayImages';
import { isHostedWorkflowImageUrl } from '@contracts/listingImageUrls';

export type WorkflowImageSourceStage = 'intake' | 'testing' | 'photos';

export const WORKFLOW_IMAGE_ROLE_OPTIONS = [
  'front',
  'rear',
  'serial-plate',
  'cosmetic-detail',
  'connections',
  'top',
  'bottom',
  'side',
  'interior',
  'accessories',
  'packaging',
  'custom',
] as const;

export type WorkflowImageRole = (typeof WORKFLOW_IMAGE_ROLE_OPTIONS)[number];

export interface WorkflowImageMetadataRecord {
  attachmentId?: string;
  url: string;
  filename: string;
  alt: string;
  imageRole?: WorkflowImageRole;
  customImageRole?: string;
  sortOrder: number;
  sourceStage: WorkflowImageSourceStage;
  includedInListing: boolean;
  createdAt?: string;
  updatedAt?: string;
  ebayHostedImageCache?: EbayHostedImageCache;
}

export interface WorkflowImageAttachmentLike {
  id?: string;
  url?: string;
  filename: string;
}

interface WorkflowImageAttachmentRecord {
  attachmentId?: string;
  url: string;
  filename: string;
}

/** True for archived workflow images: files hosted under `/api/media/used-gear-workflow/`. */
export function isArchivedWorkflowImageUrl(url: string): boolean {
  const trimmed = url.trim();
  return Boolean(trimmed) && isHostedWorkflowImageUrl(trimmed);
}

function normalizeStage(value: unknown): WorkflowImageSourceStage {
  if (value === 'intake') return 'intake';
  if (value === 'testing') return 'testing';
  return 'photos';
}

function normalizeString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeImageRole(value: unknown): WorkflowImageRole | undefined {
  const normalized = normalizeString(value).toLowerCase();
  if (!normalized) return undefined;

  return WORKFLOW_IMAGE_ROLE_OPTIONS.find((role) => role === normalized);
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

function normalizeSortOrder(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value);
  }

  if (typeof value === 'string') {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }

  return fallback;
}

function buildFilename(url: string, fallback: string): string {
  const trimmedFallback = fallback.trim();
  if (trimmedFallback) return trimmedFallback;

  const urlPart = url.split('/').pop()?.trim() ?? '';
  return urlPart || 'Image';
}

function extractFilenameStem(filename: string): string {
  return filename.trim().replace(/\.[^.]+$/, '');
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
  const markerCount = markers.reduce(
    (count, marker) => count + (new RegExp(`\\b${marker}\\b`).test(normalized) ? 1 : 0),
    0,
  );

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

function normalizeMetadataRecord(value: unknown, fallbackOrder: number): WorkflowImageMetadataRecord | null {
  if (!value || typeof value !== 'object') return null;

  const record = value as Record<string, unknown>;
  const url = normalizeString(record.url)
    || normalizeString(record.src)
    || normalizeString(record.originalSource)
    || normalizeString(record.original_source);
  if (!url) return null;

  const filename = buildFilename(url, normalizeString(record.filename) || normalizeString(record.name));
  const rawAlt = normalizeString(record.alt) || normalizeString(record.altText) || normalizeString(record.alt_text);

  return {
    attachmentId: normalizeString(record.attachmentId) || normalizeString(record.attachment_id) || normalizeString(record.id) || undefined,
    url,
    filename,
    alt: resolveWorkflowAltText(rawAlt, filename, url),
    imageRole: normalizeImageRole(record.imageRole ?? record.image_role ?? record.role ?? record.imageCategory ?? record.image_category),
    customImageRole: normalizeString(record.customImageRole ?? record.custom_image_role ?? record.customRole ?? record.custom_role) || undefined,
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
    createdAt: normalizeString(record.createdAt) || normalizeString(record.created_at) || undefined,
    updatedAt: normalizeString(record.updatedAt) || normalizeString(record.updated_at) || undefined,
    ebayHostedImageCache: isEbayHostedImageCache(record.ebayHostedImageCache) ? record.ebayHostedImageCache : undefined,
  };
}

function parseRawMetadataInput(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];

    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === 'object') {
        const parsedRecord = parsed as Record<string, unknown>;
        const nested = parsedRecord.records ?? parsedRecord.images ?? parsedRecord.items ?? parsedRecord.data;
        if (Array.isArray(nested)) return nested;
        return [parsed];
      }
    } catch {
      return [];
    }

    return [];
  }

  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    const nested = record.records ?? record.images ?? record.items ?? record.data;
    if (Array.isArray(nested)) return nested;
    return [raw];
  }

  return [];
}

function compactAndSortRecords(records: WorkflowImageMetadataRecord[]): WorkflowImageMetadataRecord[] {
  return [...records]
    .sort((left, right) => {
      if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
      return left.url.localeCompare(right.url);
    })
    .map((record, index) => ({
      ...record,
      sortOrder: index + 1,
    }));
}

function compactRecordsInCurrentOrder(records: WorkflowImageMetadataRecord[]): WorkflowImageMetadataRecord[] {
  return records.map((record, index) => ({
    ...record,
    sortOrder: index + 1,
  }));
}

function parseAttachmentThumbnailUrl(value: unknown): string {
  if (!value || typeof value !== 'object') return '';

  const thumbnails = value as Record<string, unknown>;
  const large = thumbnails.large;
  if (large && typeof large === 'object' && typeof (large as Record<string, unknown>).url === 'string') {
    return ((large as Record<string, unknown>).url as string).trim();
  }

  const full = thumbnails.full;
  if (full && typeof full === 'object' && typeof (full as Record<string, unknown>).url === 'string') {
    return ((full as Record<string, unknown>).url as string).trim();
  }

  return '';
}

function normalizeAttachmentRecord(value: unknown): WorkflowImageAttachmentRecord | null {
  if (!value || typeof value !== 'object') return null;

  const record = value as Record<string, unknown>;
  const url = normalizeString(record.url)
    || normalizeString(record.src)
    || normalizeString(record.originalSource)
    || normalizeString(record.original_source)
    || parseAttachmentThumbnailUrl(record.thumbnails);
  if (!url) return null;

  return {
    attachmentId: normalizeString(record.id) || normalizeString(record.attachmentId) || normalizeString(record.attachment_id) || undefined,
    url,
    filename: buildFilename(url, normalizeString(record.filename) || normalizeString(record.name)),
  };
}

function inferStageToken(value: string): WorkflowImageSourceStage | null {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;

  if (normalized.includes('intake-') || normalized.includes('-intake-') || normalized.includes('intake_') || normalized.includes('_intake_')) {
    return 'intake';
  }

  if (normalized.includes('testing-') || normalized.includes('-testing-') || normalized.includes('testing_') || normalized.includes('_testing_')) {
    return 'testing';
  }

  if (normalized.includes('photos-') || normalized.includes('-photos-') || normalized.includes('photos_') || normalized.includes('_photos_') || normalized.includes('photography-')) {
    return 'photos';
  }

  return null;
}

function dedupeMetadataRecords(records: WorkflowImageMetadataRecord[]): WorkflowImageMetadataRecord[] {
  const seen = new Set<string>();

  return records.filter((record) => {
    const key = record.attachmentId ? `id:${record.attachmentId.toLowerCase()}` : `url:${record.url.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function dedupeAttachments(records: WorkflowImageAttachmentRecord[]): WorkflowImageAttachmentRecord[] {
  const seen = new Set<string>();

  return records.filter((record) => {
    const key = record.attachmentId ? `id:${record.attachmentId.toLowerCase()}` : `url:${record.url.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function findMetadataRecord(
  attachment: WorkflowImageAttachmentRecord,
  byAttachmentId: Map<string, WorkflowImageMetadataRecord>,
  byUrl: Map<string, WorkflowImageMetadataRecord>,
): WorkflowImageMetadataRecord | undefined {
  const attachmentId = attachment.attachmentId?.toLowerCase();
  if (attachmentId && byAttachmentId.has(attachmentId)) {
    return byAttachmentId.get(attachmentId);
  }

  return byUrl.get(attachment.url.toLowerCase());
}

export function parseWorkflowImageMetadata(raw: unknown): WorkflowImageMetadataRecord[] {
  const values = parseRawMetadataInput(raw);

  return compactAndSortRecords(
    dedupeMetadataRecords(
      values
        .map((value, index) => normalizeMetadataRecord(value, index + 1))
        .filter((record): record is WorkflowImageMetadataRecord => record !== null),
    ),
  );
}

export function serializeWorkflowImageMetadata(records: WorkflowImageMetadataRecord[]): string {
  if (records.length === 0) return '';
  return JSON.stringify(compactAndSortRecords(records));
}

export function getSortedWorkflowImageMetadata(records: WorkflowImageMetadataRecord[]): WorkflowImageMetadataRecord[] {
  return compactAndSortRecords(records);
}

export function getIncludedWorkflowImageMetadata(records: WorkflowImageMetadataRecord[]): WorkflowImageMetadataRecord[] {
  return compactAndSortRecords(records).filter((record) => (
    record.includedInListing && isArchivedWorkflowImageUrl(record.url)
  ));
}

export function isOriginalWorkflowImage(filename: string, url?: string): boolean {
  return /(^|[-_.\s])original([-_.\s]|$)/i.test(`${filename} ${url ?? ''}`);
}

export function isProcessedWorkflowImage(filename: string, url?: string): boolean {
  const sample = `${filename} ${url ?? ''}`.toLowerCase();
  if (isOriginalWorkflowImage(filename, url)) return false;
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

export function getListingWorkflowImageMetadata(
  records: WorkflowImageMetadataRecord[],
): WorkflowImageMetadataRecord[] {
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
export function getPublishableWorkflowImageMetadata(records: WorkflowImageMetadataRecord[]): WorkflowImageMetadataRecord[] {
  return getIncludedWorkflowImageMetadata(getListingWorkflowImageMetadata(records.filter((record) => record.sourceStage !== 'intake')));
}

export function filterWorkflowImageMetadataByStage(
  records: WorkflowImageMetadataRecord[],
  stage: WorkflowImageSourceStage,
): WorkflowImageMetadataRecord[] {
  return compactAndSortRecords(records).filter((record) => (
    record.sourceStage === stage && isArchivedWorkflowImageUrl(record.url)
  ));
}

export function replaceWorkflowImageMetadataStage(
  records: WorkflowImageMetadataRecord[],
  stage: WorkflowImageSourceStage,
  nextStageRecords: WorkflowImageMetadataRecord[],
): WorkflowImageMetadataRecord[] {
  const sortedRecords = compactAndSortRecords(records);
  const normalizedStageRecords = compactAndSortRecords(nextStageRecords).map((record) => ({
    ...record,
    sourceStage: stage,
  }));
  const nextRecords: WorkflowImageMetadataRecord[] = [];
  let stageIndex = 0;

  sortedRecords.forEach((record) => {
    if (record.sourceStage !== stage) {
      nextRecords.push(record);
      return;
    }

    const replacement = normalizedStageRecords[stageIndex];
    stageIndex += 1;
    if (replacement) {
      nextRecords.push(replacement);
    }
  });

  while (stageIndex < normalizedStageRecords.length) {
    nextRecords.push(normalizedStageRecords[stageIndex]!);
    stageIndex += 1;
  }

  return compactAndSortRecords(nextRecords);
}

export function filterWorkflowAttachmentsByStage<T extends WorkflowImageAttachmentLike>(
  attachments: T[],
  records: WorkflowImageMetadataRecord[],
  stage: WorkflowImageSourceStage,
): T[] {
  const stageRecords = filterWorkflowImageMetadataByStage(records, stage);
  if (stageRecords.length === 0) {
    return [];
  }

  const stageAttachmentIds = new Set(
    stageRecords
      .map((record) => record.attachmentId?.trim().toLowerCase())
      .filter((value): value is string => Boolean(value)),
  );
  const stageUrls = new Set(stageRecords.map((record) => record.url.trim().toLowerCase()));

  return attachments.filter((attachment) => {
    if (!isArchivedWorkflowImageUrl(attachment.url ?? '')) return false;

    const attachmentId = attachment.id?.trim().toLowerCase();
    if (attachmentId && stageAttachmentIds.has(attachmentId)) {
      return true;
    }

    const url = attachment.url?.trim().toLowerCase();
    return Boolean(url && stageUrls.has(url));
  });
}

export function inferWorkflowAttachmentStage(attachment: WorkflowImageAttachmentLike): WorkflowImageSourceStage | null {
  return inferStageToken(attachment.filename) || inferStageToken(attachment.url ?? '');
}

export function filterWorkflowAttachmentsByInferredStage<T extends WorkflowImageAttachmentLike>(
  attachments: T[],
  stage: WorkflowImageSourceStage,
): T[] {
  return attachments.filter((attachment) => (
    isArchivedWorkflowImageUrl(attachment.url ?? '')
    && inferWorkflowAttachmentStage(attachment) === stage
  ));
}

export function mergeWorkflowImageMetadata(params: {
  attachments: Array<Record<string, unknown>>;
  existingMetadata: WorkflowImageMetadataRecord[];
  sourceStage: WorkflowImageSourceStage;
  nowIso: string;
}): WorkflowImageMetadataRecord[] {
  const attachments = dedupeAttachments(
    params.attachments
      .map((attachment) => normalizeAttachmentRecord(attachment))
      .filter((record): record is WorkflowImageAttachmentRecord => record !== null),
  );
  if (attachments.length === 0) return [];

  const existing = compactAndSortRecords(params.existingMetadata);
  const byAttachmentId = new Map(
    existing
      .filter((record) => record.attachmentId)
      .map((record) => [record.attachmentId!.toLowerCase(), record] as const),
  );
  const byUrl = new Map(existing.map((record) => [record.url.toLowerCase(), record] as const));
  const matchedKeys = new Set<string>();
  const matchedExisting: WorkflowImageMetadataRecord[] = [];
  const appendedNew: WorkflowImageMetadataRecord[] = [];

  attachments.forEach((attachment) => {
    const match = findMetadataRecord(attachment, byAttachmentId, byUrl);

    if (match) {
      matchedKeys.add(match.attachmentId ? `id:${match.attachmentId.toLowerCase()}` : `url:${match.url.toLowerCase()}`);
      const canonicalUrl = isArchivedWorkflowImageUrl(match.url) ? match.url : attachment.url;
      matchedExisting.push({
        ...match,
        attachmentId: attachment.attachmentId ?? match.attachmentId,
        url: canonicalUrl,
        filename: attachment.filename,
      });
      return;
    }

    appendedNew.push({
      attachmentId: attachment.attachmentId,
      url: attachment.url,
      filename: attachment.filename,
      alt: '',
      imageRole: undefined,
      customImageRole: undefined,
      sortOrder: existing.length + appendedNew.length + 1,
      sourceStage: params.sourceStage,
      includedInListing: true,
      createdAt: params.nowIso,
      updatedAt: params.nowIso,
    });
  });

  const retainedExisting = compactAndSortRecords(matchedExisting).filter((record) => {
    const key = record.attachmentId ? `id:${record.attachmentId.toLowerCase()}` : `url:${record.url.toLowerCase()}`;
    return matchedKeys.has(key);
  });

  return compactAndSortRecords([...retainedExisting, ...appendedNew]);
}

export function reorderWorkflowImageMetadata(
  records: WorkflowImageMetadataRecord[],
  orderedUrls: string[],
): WorkflowImageMetadataRecord[] {
  const sortedRecords = compactAndSortRecords(records);
  const byUrl = new Map(sortedRecords.map((record) => [record.url.toLowerCase(), record] as const));
  const seen = new Set<string>();
  const reordered: WorkflowImageMetadataRecord[] = [];

  orderedUrls.forEach((url) => {
    const key = url.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    const record = byUrl.get(key);
    if (!record) return;
    seen.add(key);
    reordered.push(record);
  });

  sortedRecords.forEach((record) => {
    const key = record.url.toLowerCase();
    if (seen.has(key)) return;
    reordered.push(record);
  });

  return compactRecordsInCurrentOrder(reordered);
}

export function updateWorkflowImageAltText(
  records: WorkflowImageMetadataRecord[],
  url: string,
  alt: string,
  nowIso: string,
): WorkflowImageMetadataRecord[] {
  const key = url.trim().toLowerCase();
  return compactAndSortRecords(records).map((record) => (
    record.url.toLowerCase() === key
      ? {
          ...record,
          alt,
          updatedAt: nowIso,
        }
      : record
  ));
}

export function updateWorkflowImageInclusion(
  records: WorkflowImageMetadataRecord[],
  url: string,
  includedInListing: boolean,
  nowIso: string,
): WorkflowImageMetadataRecord[] {
  const key = url.trim().toLowerCase();
  return compactAndSortRecords(records).map((record) => (
    record.url.toLowerCase() === key
      ? {
          ...record,
          includedInListing,
          updatedAt: nowIso,
        }
      : record
  ));
}

export function updateWorkflowImageRole(
  records: WorkflowImageMetadataRecord[],
  url: string,
  imageRole: WorkflowImageRole | undefined,
  customImageRole: string,
  nowIso: string,
): WorkflowImageMetadataRecord[] {
  const key = url.trim().toLowerCase();
  return compactAndSortRecords(records).map((record) => {
    if (record.url.toLowerCase() !== key) return record;

    const normalizedCustomRole = customImageRole.trim();
    return {
      ...record,
      imageRole,
      customImageRole: imageRole === 'custom' && normalizedCustomRole ? normalizedCustomRole : undefined,
      updatedAt: nowIso,
    };
  });
}
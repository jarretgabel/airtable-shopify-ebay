import { findWorkflowImageAttachmentFieldName, findWorkflowImageMetadataFieldName, parseWorkflowImageAttachments } from '@/components/approval/workflowListingImageHelpers';
import { getImageVariantUrl } from '@/services/imageVariantUrl';
import { getIncludedWorkflowImageMetadata, parseWorkflowImageMetadata } from '@/services/workflowImageMetadata';
import type { AirtableRecord } from '@/types/airtable';

interface RawAttachment { url?: unknown; thumbnails?: { large?: { url?: unknown }; full?: { url?: unknown } } }

/** All photos on a record: hosted workflow images (small copy when available) or Airtable attachment thumbnails. */
export function getRecordPhotoUrls(record: AirtableRecord, width: 400 | 800 = 400): string[] {
  const fieldNames = Object.keys(record.fields);
  // Listing photos recorded in the workflow image metadata come first: the photographer's chosen set, in order.
  const metadataField = findWorkflowImageMetadataFieldName(fieldNames);
  if (metadataField) {
    const metadata = parseWorkflowImageMetadata(record.fields[metadataField]);
    const included = getIncludedWorkflowImageMetadata(metadata);
    const urls = (included.length > 0 ? included : metadata).map((image) => image.url).filter((url) => /^https?:\/\/|^\//.test(url));
    if (urls.length > 0) return urls.map((url) => getImageVariantUrl(url, width));
  }
  const fieldName = findWorkflowImageAttachmentFieldName(fieldNames);
  if (!fieldName) return [];
  const hosted = parseWorkflowImageAttachments(record.fields[fieldName]).map((image) => getImageVariantUrl(image.url, width));
  if (hosted.length > 0) return hosted;
  const raw = record.fields[fieldName];
  if (!Array.isArray(raw)) return [];
  return (raw as RawAttachment[])
    .map((item) => item?.thumbnails?.large?.url ?? item?.url)
    .filter((url): url is string => typeof url === 'string' && /^https:\/\//.test(url));
}

export function getRecordThumbnailUrl(record: AirtableRecord, width: 400 | 800 = 400): string | null {
  return getRecordPhotoUrls(record, width)[0] ?? null;
}

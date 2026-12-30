export type ListingReviewTarget = 'shopify' | 'ebay';

export interface ListingReviewInput {
  target: ListingReviewTarget;
  fields: Record<string, unknown>;
  recordId?: string | null;
  /** The generated listing page, when known. It also shows notes that come from other fields. */
  bodyHtml?: string | null;
}

// Each list is in the order that channel's draft builder reads it, so only the value buyers would see is checked.
const TITLE_FIELDS: Record<ListingReviewTarget, readonly string[]> = {
  shopify: ['Shopify REST Title', 'Shopify Title', 'Shopify GraphQL Title', 'Item Title', 'Title', 'Name', 'shopify_rest_title'],
  ebay: ['eBay Inventory Product Title', 'Item Title', 'Title'],
};
const DESCRIPTION_FIELDS: Record<ListingReviewTarget, readonly string[]> = {
  shopify: ['Description', 'Item Description', 'Shopify REST Body Description', 'Shopify Body Description', 'shopify_rest_body_description', 'shopify_body_description'],
  ebay: ['Description', 'Item Description', 'eBay Inventory Product Description'],
};
export const LISTING_KEY_FEATURES_FIELDS: Record<ListingReviewTarget, readonly string[]> = {
  shopify: [
    'Shopify Body Key Features JSON', 'Shopify REST Body Key Features JSON', 'Shopify Body Key Features', 'Shopify REST Body Key Features',
    'Key Features JSON', 'Key Features', 'Features JSON', 'Features', 'Key Features (Key, Value)',
    'shopify_body_key_features_json', 'shopify_rest_body_key_features_json', 'shopify_body_key_features', 'shopify_rest_body_key_features',
  ],
  ebay: [
    'Key Features (Key, Value)', 'eBay Body Key Features JSON', 'eBay Body Key Features', 'eBay Listing Key Features JSON', 'eBay Listing Key Features',
    'Key Features JSON', 'Key Features', 'Features JSON', 'Features',
    'ebay_body_key_features_json', 'ebay_body_key_features', 'ebay_listing_key_features_json', 'ebay_listing_key_features',
  ],
};

const MIN_RECORD_ID_SUFFIX_LENGTH = 8;

/** True when text still carries the "[CHECK]" marker the AI writer adds to facts a person must confirm. */
export function hasReviewMarker(value: string): boolean {
  return /\[\s*CHECK\b[^\]]*\]/i.test(value);
}

function toText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return (typeof value === 'object' ? JSON.stringify(value) : String(value)).trim();
}

function readFirst(fields: Record<string, unknown>, fieldNames: readonly string[]): string {
  for (const fieldName of fieldNames) {
    const text = toText(fields[fieldName]);
    if (text) return text;
  }
  return '';
}

/** True for titles that were auto-built with a record ID, such as "MIT MI-330 - M98zWyDjWKmRGw" on record recM98zWyDjWKmRGw. */
export function titleEndsWithRecordId(title: string, recordId: string | null | undefined): boolean {
  const shortId = toText(recordId).replace(/^rec[-_]?/i, '');
  const trimmedTitle = title.trim();
  if (shortId.length < MIN_RECORD_ID_SUFFIX_LENGTH || !trimmedTitle.endsWith(shortId)) return false;
  const before = trimmedTitle.slice(0, -shortId.length);
  return before === '' || /(?:[\s\-–—]|rec[-_]?)$/i.test(before);
}

function getMarkedFeatureNames(raw: string): string[] {
  let entries: string[][] | null = null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      entries = parsed.map((entry: { feature?: unknown; name?: unknown; value?: unknown } | null) => [
        toText(entry?.feature ?? entry?.name),
        toText(entry?.value),
      ]);
    }
  } catch {
    // Not JSON: one "Feature,Value" pair per line.
  }
  entries ??= raw.split(/\r?\n/).map((line) => [line.split(/[,\t:]/)[0].replace(/^"|"$/g, '').trim(), line]);
  return entries
    .filter((entry) => entry.some(hasReviewMarker))
    .map(([name]) => name.replace(/\s*\[\s*CHECK\b[^\]]*\]/gi, '').trim())
    .filter(Boolean);
}

/** What a person must fix before this listing can go live on one channel. Empty when nothing is left to review. */
export function getListingReviewIssues({ target, fields, recordId, bodyHtml }: ListingReviewInput): string[] {
  const issues: string[] = [];
  const title = readFirst(fields, TITLE_FIELDS[target]);
  if (hasReviewMarker(title)) issues.push('Title contains [CHECK]');
  if (titleEndsWithRecordId(title, recordId)) issues.push('Title ends in the internal record ID');

  if (hasReviewMarker(readFirst(fields, DESCRIPTION_FIELDS[target]))) issues.push('Description contains [CHECK]');

  const keyFeatures = readFirst(fields, LISTING_KEY_FEATURES_FIELDS[target]);
  if (hasReviewMarker(keyFeatures)) {
    const names = getMarkedFeatureNames(keyFeatures);
    issues.push(`Key Features contain [CHECK]${names.length > 0 ? ` (${names.join(', ')})` : ''}`);
  }

  if (issues.every((issue) => !issue.includes('[CHECK]')) && hasReviewMarker(bodyHtml ?? '')) {
    issues.push('Listing page contains [CHECK] (look in the testing and cosmetic notes)');
  }
  return issues;
}

export function buildListingReviewMessage(channelLabel: string, issues: string[]): string {
  const advice = issues.some((issue) => issue.includes('[CHECK]'))
    ? ' Confirm each marked fact and remove [CHECK], or delete the fact.'
    : '';
  return `Fix before publishing to ${channelLabel}: ${issues.join('; ')}.${advice}`;
}

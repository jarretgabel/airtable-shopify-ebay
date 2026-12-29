import { formatShipTo, parseSaleBuyer, type SaleBuyer } from '../../shared/contracts/salePrice.js';
import { createHash } from 'node:crypto';
import { HttpError } from '../../shared/errors.js';
import { getEbayShippingPolicyWeightError } from '../../shared/contracts/ebayShippingPolicy.js';
import { isEbayHostedImageCache, type EbayHostedImageCache } from '../../shared/contracts/ebayImages.js';
import { detectSupportedImageMimeType } from '../../shared/imageFormat.js';
import { normalizeProductImageFilename } from '../../shared/imageNaming.js';
import { getOptionalSecret, requireSecret } from '../../shared/secrets.js';

export interface EbayInventoryItem {
  sku: string;
  product?: {
    title?: string;
    description?: string;
    imageUrls?: string[];
    aspects?: Record<string, string[]>;
    brand?: string;
    mpn?: string;
  };
  condition?: string;
  conditionDescription?: string;
  availability?: {
    shipToLocationAvailability?: { quantity?: number };
  };
}

export interface EbayOffer {
  offerId?: string;
  sku: string;
  status?: 'UNPUBLISHED' | 'PUBLISHED' | 'ENDED';
  listingId?: string;
  availableQuantity?: number;
  format?: string;
  marketplaceId?: string;
  categoryId?: string;
  listingDescription?: string;
  listingDuration?: string;
  merchantLocationKey?: string;
  includeCatalogProductDetails?: boolean;
  pricingSummary?: {
    price?: { value: string; currency: string };
  };
  listingPolicies?: {
    fulfillmentPolicyId?: string;
    paymentPolicyId?: string;
    returnPolicyId?: string;
  };
}

interface EbayOfferResponse extends EbayOffer {
  listing?: {
    listingId?: string;
  };
}

export interface EbayInventoryPage {
  inventoryItems: EbayInventoryItem[];
  total: number;
  href?: string;
  next?: string;
}

export interface EbayOfferPage {
  offers: EbayOffer[];
  total: number;
}

export interface EbayOfferDetails extends EbayOffer {
  offerId: string;
  marketplaceId: string;
  format: string;
  listingDuration: string;
  includeCatalogProductDetails: boolean;
  hideBuyerDetails?: boolean;
  quantityLimitPerBuyer?: number;
}

export interface EbayCategorySuggestion {
  id: string;
  name: string;
  path: string;
  level: number;
}

export interface EbayCategoryTreeNode {
  id: string;
  name: string;
  path: string;
  level: number;
  hasChildren: boolean;
}

export interface EbayBusinessPolicyOption {
  policyId: string;
  name: string;
  marketplaceId: string;
  description?: string;
  categoryTypes?: string[];
}

export interface EbayBusinessPoliciesByType {
  marketplaceId: string;
  fulfillmentPolicies: EbayBusinessPolicyOption[];
  paymentPolicies: EbayBusinessPolicyOption[];
  returnPolicies: EbayBusinessPolicyOption[];
}

export interface EbayLocationConfig {
  key: string;
  name: string;
  country: string;
  postalCode: string;
  city: string;
  stateOrProvince: string;
}

export interface EbayBusinessPolicyConfig {
  fulfillmentPolicyId: string;
  paymentPolicyId: string;
  returnPolicyId: string;
}

export interface EbayPublishSetup {
  locationConfig: EbayLocationConfig;
  policyConfig: EbayBusinessPolicyConfig;
}

export interface EbaySampleListingResult {
  mode: 'inventory' | 'trading' | 'trading-verify';
  sku: string;
  status: 'UNPUBLISHED' | 'ACTIVE' | 'VERIFIED';
  offerId?: string;
  listingId?: string;
}

export interface EbayApprovalPushResult {
  sku: string;
  offerId: string;
  listingId: string;
  wasExistingOffer: boolean;
}

export interface EbayUploadedImageResult {
  url: string;
  sha256?: string;
  reused?: boolean;
}

function isEbayHostedImageUrl(value: string): boolean {
  try {
    return new URL(value).hostname.toLowerCase().endsWith('.ebayimg.com');
  } catch {
    return false;
  }
}

function requirePreparedEbayImageUrls(inventoryItem: Record<string, unknown>): void {
  const product = inventoryItem.product;
  if (!product || typeof product !== 'object') return;

  const imageUrls = (product as Record<string, unknown>).imageUrls;
  if (!Array.isArray(imageUrls)) return;

  const externalImageIndex = imageUrls.findIndex((url) => typeof url === 'string' && !isEbayHostedImageUrl(url));
  if (externalImageIndex < 0) return;

  throw new HttpError(400, `eBay image ${externalImageIndex + 1} was not prepared before publishing. Upload all approved images to eBay, then retry.`, {
    service: 'ebay',
    code: 'EBAY_IMAGE_NOT_PREPARED',
    retryable: true,
  });
}

function resolveImageMimeType(contentType: string | null, bytes: Buffer): string | null {
  const normalizedContentType = contentType?.split(';')[0]?.trim().toLowerCase() ?? '';
  return normalizedContentType.startsWith('image/')
    ? normalizedContentType
    : detectSupportedImageMimeType(bytes);
}

function inferImageFileNameFromUrl(url: string, index: number, mimeType: string): string {
  try {
    const parsed = new URL(url);
    const pathnamePart = parsed.pathname.split('/').filter(Boolean).at(-1) || '';
    const clean = pathnamePart.replace(/[^a-zA-Z0-9._-]/g, '').trim();
    if (clean && /\.[a-z0-9]{2,5}$/i.test(clean)) return clean;
  } catch {
    // Fall through.
  }
  const extension = mimeType === 'image/png'
    ? 'png'
    : mimeType === 'image/gif'
      ? 'gif'
      : mimeType === 'image/webp'
        ? 'webp'
        : mimeType === 'image/bmp'
          ? 'bmp'
          : mimeType === 'image/tiff'
            ? 'tif'
            : 'jpg';
  return `listing-image-${index + 1}.${extension}`;
}

export async function uploadExternalImageUrlToEbayHostedPictures(
  sourceUrl: string,
  index = 0,
  cachedImage?: EbayHostedImageCache,
): Promise<EbayUploadedImageResult> {
  if (cachedImage !== undefined && !isEbayHostedImageCache(cachedImage)) {
    throw new HttpError(400, 'Invalid saved eBay image fingerprint or hosted URL.', {
      service: 'ebay',
      code: 'INVALID_EBAY_IMAGE_CACHE',
      retryable: false,
    });
  }
  const normalizedUrl = sourceUrl.trim();
  if (!normalizedUrl) {
    throw new HttpError(400, 'sourceUrl is required', {
      service: 'ebay',
      code: 'INVALID_IMAGE_UPLOAD_URL',
      retryable: false,
    });
  }

  const downloadImage = async (url: string): Promise<{ bytes: Buffer; mimeType: string } | null> => {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ResolutionAVBot/1.0)',
      },
      signal: AbortSignal.timeout(EBAY_EXTERNAL_IMAGE_DOWNLOAD_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new HttpError(response.status, `Could not download listing image ${index + 1}.`, {
        service: 'ebay',
        code: 'EBAY_IMAGE_DOWNLOAD_FAILED',
        retryable: response.status >= 500,
      });
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0) {
      throw new HttpError(400, `Listing image ${index + 1} was empty.`, {
        service: 'ebay',
        code: 'EBAY_IMAGE_DOWNLOAD_EMPTY',
        retryable: false,
      });
    }

    const mimeType = resolveImageMimeType(response.headers.get('content-type'), bytes);
    return mimeType ? { bytes, mimeType } : null;
  };

  const image = await downloadImage(normalizedUrl);

  if (!image) {
    throw new HttpError(400, `Listing image ${index + 1} did not return an image file.`, {
      service: 'ebay',
      code: 'EBAY_IMAGE_DOWNLOAD_INVALID_TYPE',
      retryable: false,
    });
  }

  const sha256 = createHash('sha256').update(image.bytes).digest('hex');
  if (cachedImage?.sha256 === sha256) {
    const response = await fetch(cachedImage.url, {
      method: 'HEAD',
      redirect: 'error',
      signal: AbortSignal.timeout(EBAY_HOSTED_IMAGE_CHECK_TIMEOUT_MS),
    });
    if (response.ok) {
      if (!response.headers.get('content-type')?.toLowerCase().startsWith('image/')) {
        throw new HttpError(502, `Existing eBay image ${index + 1} did not return an image file.`, {
          service: 'ebay',
          code: 'EBAY_IMAGE_REUSE_CHECK_INVALID_TYPE',
          retryable: false,
        });
      }
      return { url: cachedImage.url, sha256, reused: true };
    }
    if (response.status !== 404 && response.status !== 410) {
      throw new HttpError(response.status, `Could not verify existing eBay image ${index + 1}.`, {
        service: 'ebay',
        code: 'EBAY_IMAGE_REUSE_CHECK_FAILED',
        retryable: response.status >= 500 || response.status === 429,
      });
    }
  }

  const uploaded = await uploadImageToEbayHostedPictures(
    inferImageFileNameFromUrl(normalizedUrl, index, image.mimeType),
    image.mimeType,
    image.bytes.toString('base64'),
  );
  return { ...uploaded, sha256, reused: false };
}

export interface EbayPublishedListing {
  item: EbayInventoryItem;
  offer: EbayOffer;
}

export interface EbayRuntimeConfig {
  authMode: 'server';
  environment: 'sandbox' | 'production';
  defaultListingApiMode: 'inventory' | 'trading' | 'trading-verify';
  publishSetup: EbayPublishSetup;
  missingLocationFields: string[];
  missingPolicyFields: string[];
  hasRequiredPublishSetup: boolean;
}

export interface EbayDashboardSnapshot {
  inventoryItems: EbayInventoryItem[];
  offers: EbayOffer[];
  recentListings: EbayPublishedListing[];
  total: number;
  warning: string | null;
  runtimeConfig: EbayRuntimeConfig;
}

interface EbayDraftPayloadBundle {
  inventoryItem: Record<string, unknown>;
  offer: Record<string, unknown>;
}

interface EbayTokenResponse {
  access_token: string;
  expires_in: number;
}

interface EbayFulfillmentPolicyShippingService {
  shippingServiceCode?: string;
}

interface EbayFulfillmentPolicyShippingOption {
  shippingServices?: EbayFulfillmentPolicyShippingService[];
}

interface EbayFulfillmentPolicyResponse {
  marketplaceId?: string;
  shippingOptions?: EbayFulfillmentPolicyShippingOption[];
}

interface EbayBusinessPolicyListResponse {
  fulfillmentPolicies?: Array<{
    fulfillmentPolicyId?: string;
    name?: string;
    marketplaceId?: string;
    description?: string;
    categoryTypes?: string[];
  }>;
  paymentPolicies?: Array<{
    paymentPolicyId?: string;
    name?: string;
    marketplaceId?: string;
    description?: string;
    categoryTypes?: string[];
  }>;
  returnPolicies?: Array<{
    returnPolicyId?: string;
    name?: string;
    marketplaceId?: string;
    description?: string;
    categoryTypes?: string[];
  }>;
}

interface EbayCategoryTreeResponse {
  categoryTreeId?: string;
}

interface EbayCategorySuggestionNode {
  category?: {
    categoryId?: string;
    categoryName?: string;
  };
  categoryTreeNodeLevel?: number;
  categoryTreeNodeAncestors?: Array<{
    categoryName?: string;
  }>;
}

interface EbayCategorySuggestionsResponse {
  categorySuggestions?: EbayCategorySuggestionNode[];
}

interface EbayCategoryTreeNodeResponse {
  category?: {
    categoryId?: string;
    categoryName?: string;
  };
  childCategoryTreeNodes?: EbayCategoryTreeNodeResponse[];
  leafCategoryTreeNode?: boolean;
  categoryTreeNodeLevel?: number;
  categoryTreeNodeAncestors?: Array<{
    categoryName?: string;
  }>;
}

interface EbayCategoryTreeFullResponse {
  rootCategoryNode?: EbayCategoryTreeNodeResponse;
}

interface EbayCategorySubtreeResponse {
  categorySubtreeNode?: EbayCategoryTreeNodeResponse;
}

interface EbayWebhookSubscriptionResponse {
  id?: string;
  subscriptionId?: string;
  callbackUrl?: string;
  destinationUrl?: string;
  eventTypes?: string[];
  topics?: string[];
}

export interface EbayWebhookSubscriptionRecord {
  id: string;
  callbackUrl: string;
  eventTypes: string[];
}

export interface EbayWebhookSubscriptionInput {
  callbackUrl: string;
  eventTypes: string[];
  requestUrl?: string;
}

interface PublishOfferContext {
  marketplaceId?: string;
  fulfillmentPolicyId?: string;
}

const DEFAULT_EBAY_APP_SCOPE = 'https://api.ebay.com/oauth/api_scope';
const DEFAULT_EBAY_WEBHOOK_SUBSCRIPTION_PATH = '/sell/notification/v1/subscription';
const DEFAULT_EBAY_WEBHOOK_EVENT_TYPES = [
  'listing.updated',
  'order.created',
  'order.cancelled',
  'order.refunded',
];
const EBAY_OFFERS_MAX_PAGE_SIZE = 25;
const SAMPLE_SKU = 'RAVMCINTOSHMA8900DEMO';
const DEFAULT_EBAY_CATEGORY_ID = '14990';

const EBAY_REST_REQUEST_TIMEOUT_MS = 12_000;
const EBAY_EXTERNAL_IMAGE_DOWNLOAD_TIMEOUT_MS = 15_000;
const EBAY_HOSTED_IMAGE_CHECK_TIMEOUT_MS = 5_000;

async function ebayRestFetch(input: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(input, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(EBAY_REST_REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
      throw new HttpError(504, `eBay request timed out after ${EBAY_REST_REQUEST_TIMEOUT_MS}ms.`, {
        service: 'ebay',
        code: 'EBAY_REQUEST_TIMEOUT',
        retryable: true,
      });
    }

    throw error;
  }
}
const MAX_VISIBLE_LISTINGS = 20;
const FALLBACK_PACKAGE_TYPES = [
  'Package/Thick Envelope',
  'Large Envelope',
  'Letter',
  'Large Package',
  'Extra Large Package',
  'UPS Letter',
  'FedEx Envelope',
  'FedEx Pak',
  'FedEx Box',
] as const;

const treeIdByMarketplace = new Map<string, string>();
const rootNodesByMarketplace = new Map<string, EbayCategoryTreeNode[]>();
const childNodesByMarketplaceAndParent = new Map<string, EbayCategoryTreeNode[]>();
const packageTypesByMarketplace = new Map<string, string[]>();

let cachedUserToken: { accessToken: string; expiresAt: number } | null = null;
let cachedAppToken: { accessToken: string; expiresAt: number } | null = null;
let pendingUserTokenPromise: Promise<string> | null = null;
let pendingAppTokenPromise: Promise<string> | null = null;

function isSandbox(): boolean {
  const environment = (getOptionalSecret('EBAY_ENV') ?? 'production').trim().toLowerCase();
  return environment === 'sandbox';
}

function getApiBaseUrl(): string {
  return isSandbox() ? 'https://api.sandbox.ebay.com' : 'https://api.ebay.com';
}

function getBasicAuthHeader(): string {
  const clientId = requireSecret('EBAY_CLIENT_ID');
  const clientSecret = requireSecret('EBAY_CLIENT_SECRET');
  return `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
}

function normalizeMarketplaceId(marketplaceId: string): string {
  return marketplaceId.trim().toUpperCase() || 'EBAY_US';
}

function cleanOptional(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function normalizeRefreshToken(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

function buildHttpsUrl(baseUrl: string, path: string): string {
  const trimmedBaseUrl = baseUrl.trim().replace(/\/$/, '');
  if (!trimmedBaseUrl) {
    throw new HttpError(400, 'eBay webhook base URL is required.', {
      service: 'ebay',
      code: 'EBAY_WEBHOOK_BASE_URL_REQUIRED',
      retryable: false,
    });
  }

  if (!/^https:\/\//i.test(trimmedBaseUrl)) {
    throw new HttpError(400, 'eBay webhook base URL must use HTTPS.', {
      service: 'ebay',
      code: 'EBAY_WEBHOOK_BASE_URL_INVALID',
      retryable: false,
    });
  }

  return `${trimmedBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
}

function parseCsvEnv(name: string, fallback: string[]): string[] {
  const raw = cleanOptional(getOptionalSecret(name));
  if (!raw) {
    return fallback;
  }

  const values = raw
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.length > 0);

  return values.length > 0 ? values : fallback;
}

function getEbayWebhookSubscriptionPath(): string {
  return cleanOptional(getOptionalSecret('EBAY_WEBHOOK_SUBSCRIPTION_PATH')) || DEFAULT_EBAY_WEBHOOK_SUBSCRIPTION_PATH;
}

function getEbayWebhookSubscriptionUrl(): string {
  return resolveApiUrl(getEbayWebhookSubscriptionPath());
}

export function getRequiredEbayWebhookCallbackUrl(): string {
  return buildHttpsUrl(requireSecret('EBAY_WEBHOOK_BASE_URL'), '/api/hooks/ebay/listings');
}

export function getEbayWebhookEventTypes(): string[] {
  return parseCsvEnv('EBAY_WEBHOOK_EVENT_TYPES', DEFAULT_EBAY_WEBHOOK_EVENT_TYPES);
}

function buildWebhookSubscriptionBody(callbackUrl: string, eventTypes: string[]): Record<string, unknown> {
  const rawOverride = cleanOptional(getOptionalSecret('EBAY_WEBHOOK_REQUEST_BODY_JSON'));
  if (rawOverride) {
    try {
      return JSON.parse(rawOverride) as Record<string, unknown>;
    } catch {
      throw new HttpError(400, 'EBAY_WEBHOOK_REQUEST_BODY_JSON must be valid JSON.', {
        service: 'ebay',
        code: 'EBAY_WEBHOOK_REQUEST_BODY_INVALID',
        retryable: false,
      });
    }
  }

  return {
    callbackUrl,
    eventTypes,
  };
}

function normalizeWebhookSubscriptionResponse(
  response: EbayWebhookSubscriptionResponse,
  callbackUrl: string,
  eventTypes: string[],
): EbayWebhookSubscriptionRecord {
  const id = cleanOptional(response.id) || cleanOptional(response.subscriptionId);
  const resolvedCallbackUrl = cleanOptional(response.callbackUrl) || cleanOptional(response.destinationUrl) || callbackUrl;
  const resolvedEventTypes = (response.eventTypes ?? response.topics ?? eventTypes)
    .map((value) => cleanOptional(value))
    .filter((value) => value.length > 0);

  if (!id) {
    throw new HttpError(502, 'eBay webhook registration returned no subscription identifier.', {
      service: 'ebay',
      code: 'EBAY_WEBHOOK_SUBSCRIPTION_ID_MISSING',
      retryable: false,
    });
  }

  return {
    id,
    callbackUrl: resolvedCallbackUrl,
    eventTypes: resolvedEventTypes,
  };
}

export async function registerWebhookSubscription(input: EbayWebhookSubscriptionInput): Promise<EbayWebhookSubscriptionRecord> {
  const token = await getValidUserToken();
  const requestUrl = input.requestUrl?.trim() || getEbayWebhookSubscriptionUrl();
  const body = buildWebhookSubscriptionBody(input.callbackUrl, input.eventTypes);

  const response = await fetch(requestUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Accept-Language': 'en-US',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new HttpError(response.status, `eBay webhook registration failed: ${await readErrorPayload(response)}`, {
      service: 'ebay',
      code: 'EBAY_WEBHOOK_REGISTRATION_FAILED',
      retryable: response.status >= 500,
    });
  }

  const responseBody = await response.json() as EbayWebhookSubscriptionResponse;
  return normalizeWebhookSubscriptionResponse(responseBody, input.callbackUrl, input.eventTypes);
}

const EBAY_NOTIFICATION_API = '/commerce/notification/v1';

async function ebayNotificationWrite(path: string, token: string, body: Record<string, unknown>): Promise<{ id: string; body: Record<string, unknown> }> {
  const response = await ebayRestFetch(resolveApiUrl(`${EBAY_NOTIFICATION_API}${path}`), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Accept-Language': 'en-US',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new HttpError(response.status, `eBay notification setup failed: ${await readErrorPayload(response)}`, {
      service: 'ebay',
      code: 'EBAY_NOTIFICATION_SETUP_FAILED',
      retryable: response.status >= 500,
    });
  }

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? JSON.parse(text) as Record<string, unknown> : {};
  } catch {
    parsed = {};
  }

  const location = response.headers.get('Location') ?? '';
  return { id: location.split('/').filter(Boolean).pop() ?? '', body: parsed };
}

async function ebayNotificationList<T>(path: string, token: string, key: string): Promise<T[]> {
  const items: T[] = [];
  let next: string | undefined = `${EBAY_NOTIFICATION_API}${path}?limit=100`;
  for (let page = 0; next && page < 10; page += 1) {
    const response: { next?: string } & Record<string, unknown> = await ebayJsonRequest(next, token);
    items.push(...((response[key] as T[] | undefined) ?? []));
    next = typeof response.next === 'string' && response.next ? response.next : undefined;
  }

  return items;
}

export async function listNotificationDestinations(): Promise<Array<{ destinationId: string; endpoint: string; status: string }>> {
  const items = await ebayNotificationList<{ destinationId?: string; status?: string; deliveryConfig?: { endpoint?: string } }>('/destination', await getAppToken(), 'destinations');
  return items.map((item) => ({
    destinationId: cleanOptional(item.destinationId),
    endpoint: cleanOptional(item.deliveryConfig?.endpoint),
    status: cleanOptional(item.status),
  }));
}

export async function listNotificationSubscriptions(): Promise<Array<{ subscriptionId: string; topicId: string; destinationId: string; status: string }>> {
  const items = await ebayNotificationList<{ subscriptionId?: string; topicId?: string; destinationId?: string; status?: string }>('/subscription', await getValidUserToken(), 'subscriptions');
  return items.map((item) => ({
    subscriptionId: cleanOptional(item.subscriptionId),
    topicId: cleanOptional(item.topicId),
    destinationId: cleanOptional(item.destinationId),
    status: cleanOptional(item.status),
  }));
}

export async function getNotificationTopicSchemaVersion(topicId: string): Promise<string> {
  const topic = await ebayJsonRequest<{ supportedPayloads?: Array<{ schemaVersion?: string; deliveryProtocol?: string; format?: string[] }> }>(
    `${EBAY_NOTIFICATION_API}/topic/${encodeURIComponent(topicId)}`,
    await getAppToken(),
  );
  const payload = (topic.supportedPayloads ?? []).find((item) => cleanOptional(item.deliveryProtocol) === 'HTTPS' && (item.format ?? []).includes('JSON'));
  const schemaVersion = cleanOptional(payload?.schemaVersion);
  if (!schemaVersion) {
    throw new HttpError(502, `eBay topic ${topicId} has no HTTPS/JSON payload schema version.`, {
      service: 'ebay',
      code: 'EBAY_NOTIFICATION_TOPIC_SCHEMA_MISSING',
      retryable: false,
    });
  }

  return schemaVersion;
}

// eBay verifies the endpoint with the challenge handshake while this call is in flight, so the endpoint must already be deployed.
export async function createNotificationDestination(input: { name: string; endpoint: string; verificationToken: string }): Promise<string> {
  const result = await ebayNotificationWrite('/destination', await getAppToken(), {
    name: input.name,
    status: 'ENABLED',
    deliveryConfig: { endpoint: input.endpoint, verificationToken: input.verificationToken },
  });

  if (!result.id) {
    throw new HttpError(502, 'eBay created the destination but returned no identifier.', {
      service: 'ebay',
      code: 'EBAY_NOTIFICATION_DESTINATION_ID_MISSING',
      retryable: false,
    });
  }

  return result.id;
}

export async function createNotificationSubscription(input: { destinationId: string; topicId: string; schemaVersion: string }): Promise<string> {
  const result = await ebayNotificationWrite('/subscription', await getValidUserToken(), {
    topicId: input.topicId,
    status: 'ENABLED',
    destinationId: input.destinationId,
    payload: { format: 'JSON', schemaVersion: input.schemaVersion, deliveryProtocol: 'HTTPS' },
  });

  return result.id || cleanOptional(result.body.subscriptionId);
}

// Read-only. The fulfillment read shows whether the token can read orders; the subscription read shows whether it
// carries the notification-subscription scope that creating subscriptions needs.
export async function probeNotificationAccess(): Promise<{ orders: string; subscriptions: string }> {
  const token = await getValidUserToken();
  const probe = async (path: string): Promise<string> => {
    try {
      await ebayJsonRequest(path, token);
      return 'ok';
    } catch (error) {
      return error instanceof HttpError ? `HTTP ${error.statusCode}: ${error.message.slice(0, 200)}` : 'failed';
    }
  };

  return {
    orders: await probe('/sell/fulfillment/v1/order?limit=1'),
    subscriptions: await probe(`${EBAY_NOTIFICATION_API}/subscription?limit=10`),
  };
}

// Asks eBay to send a mocked, signed test notification (it carries a notificationId) to the subscription's destination.
export async function testNotificationSubscription(subscriptionId: string): Promise<void> {
  const response = await ebayRestFetch(resolveApiUrl(`${EBAY_NOTIFICATION_API}/subscription/${encodeURIComponent(subscriptionId)}/test`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${await getValidUserToken()}`, 'Accept-Language': 'en-US' },
  });

  if (!response.ok) {
    throw new HttpError(response.status, `eBay subscription test failed: ${await readErrorPayload(response)}`, {
      service: 'ebay',
      code: 'EBAY_NOTIFICATION_TEST_FAILED',
      retryable: response.status >= 500,
    });
  }
}

const NOTIFICATION_PUBLIC_KEY_TTL_MS = 60 * 60 * 1000;
const notificationPublicKeyCache = new Map<string, { value: { key: string; algorithm?: string; digest?: string }; expiresAt: number }>();

export async function getNotificationPublicKey(keyId: string): Promise<{ key: string; algorithm?: string; digest?: string }> {
  const cached = notificationPublicKeyCache.get(keyId);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }

  const token = await getAppToken();
  const response = await ebayJsonRequest<{ key?: string; algorithm?: string; digest?: string }>(
    `/commerce/notification/v1/public_key/${encodeURIComponent(keyId)}`,
    token,
  );
  const key = cleanOptional(response.key);
  if (!key) {
    throw new HttpError(502, 'eBay returned no public key for the notification signature.', {
      service: 'ebay',
      code: 'EBAY_NOTIFICATION_PUBLIC_KEY_MISSING',
      retryable: true,
    });
  }

  const value = { key, algorithm: cleanOptional(response.algorithm) || undefined, digest: cleanOptional(response.digest) || undefined };
  notificationPublicKeyCache.set(keyId, { value, expiresAt: Date.now() + NOTIFICATION_PUBLIC_KEY_TTL_MS });
  return value;
}

export async function getOrderLineItems(orderId: string): Promise<Array<{ legacyItemId: string; sku: string; salePrice?: number; buyer?: SaleBuyer }>> {
  const token = await getValidUserToken();
  const order = await ebayJsonRequest<{
    legacyOrderId?: string;
    buyer?: { username?: string };
    fulfillmentStartInstructions?: Array<{
      shippingStep?: {
        shipTo?: {
          fullName?: string;
          email?: string;
          primaryPhone?: { phoneNumber?: string };
          contactAddress?: { addressLine1?: string; addressLine2?: string; city?: string; stateOrProvince?: string; postalCode?: string; countryCode?: string };
        };
      };
    }>;
    lineItems?: Array<{ legacyItemId?: string; sku?: string; lineItemCost?: { value?: string } }>;
  }>(
    `/sell/fulfillment/v1/order/${encodeURIComponent(orderId)}`,
    token,
  );

  const shipTo = order.fulfillmentStartInstructions?.[0]?.shippingStep?.shipTo;
  const address = shipTo?.contactAddress;
  const buyer = parseSaleBuyer({
    name: shipTo?.fullName,
    email: shipTo?.email,
    phone: shipTo?.primaryPhone?.phoneNumber,
    shipTo: formatShipTo([address?.addressLine1, address?.addressLine2, address?.city, address?.stateOrProvince, address?.postalCode, address?.countryCode]),
    username: order.buyer?.username,
    orderRef: order.legacyOrderId || orderId,
  });

  return (order.lineItems ?? []).map((item) => {
    const cost = Number(item.lineItemCost?.value);
    return {
      legacyItemId: cleanOptional(item.legacyItemId),
      sku: cleanOptional(item.sku),
      ...(Number.isFinite(cost) ? { salePrice: cost } : {}),
      ...(buyer ? { buyer } : {}),
    };
  });
}

export async function deleteWebhookSubscription(subscriptionId: string, requestUrl?: string): Promise<void> {
  const token = await getValidUserToken();
  const resolvedRequestUrl = requestUrl?.trim() || `${getEbayWebhookSubscriptionUrl().replace(/\/$/, '')}/${encodeURIComponent(subscriptionId)}`;

  const response = await fetch(resolvedRequestUrl, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
      'Accept-Language': 'en-US',
    },
  });

  if (!response.ok) {
    throw new HttpError(response.status, `eBay webhook deletion failed: ${await readErrorPayload(response)}`, {
      service: 'ebay',
      code: 'EBAY_WEBHOOK_DELETE_FAILED',
      retryable: response.status >= 500,
    });
  }
}

function isValidEbaySku(sku: string): boolean {
  return /^[A-Za-z0-9]{1,50}$/.test(sku);
}

function getDefaultListingApiMode(): 'inventory' | 'trading' | 'trading-verify' {
  const raw = (getOptionalSecret('EBAY_LISTING_API') ?? 'inventory').trim().toLowerCase();
  return raw === 'trading' || raw === 'trading-verify' ? raw : 'inventory';
}

function getDefaultPublishSetup(): EbayPublishSetup {
  const locationKey = cleanOptional(getOptionalSecret('EBAY_LOCATION_KEY'));
  return {
    locationConfig: {
      key: locationKey,
      name: cleanOptional(getOptionalSecret('EBAY_LOCATION_NAME')) || locationKey,
      country: cleanOptional(getOptionalSecret('EBAY_LOCATION_COUNTRY')).toUpperCase(),
      postalCode: cleanOptional(getOptionalSecret('EBAY_LOCATION_POSTAL_CODE')),
      city: cleanOptional(getOptionalSecret('EBAY_LOCATION_CITY')),
      stateOrProvince: cleanOptional(getOptionalSecret('EBAY_LOCATION_STATE')),
    },
    policyConfig: {
      fulfillmentPolicyId: cleanOptional(getOptionalSecret('EBAY_FULFILLMENT_POLICY_ID')),
      paymentPolicyId: cleanOptional(getOptionalSecret('EBAY_PAYMENT_POLICY_ID')),
      returnPolicyId: cleanOptional(getOptionalSecret('EBAY_RETURN_POLICY_ID')),
    },
  };
}

export function getRuntimeConfig(): EbayRuntimeConfig {
  const publishSetup = getDefaultPublishSetup();
  const missingLocationFields = getMissingLocationFields(publishSetup.locationConfig);
  const missingPolicyFields = getMissingPolicyFields(publishSetup.policyConfig);

  return {
    authMode: 'server',
    environment: isSandbox() ? 'sandbox' : 'production',
    defaultListingApiMode: getDefaultListingApiMode(),
    publishSetup,
    missingLocationFields,
    missingPolicyFields,
    hasRequiredPublishSetup: missingLocationFields.length === 0 && missingPolicyFields.length === 0,
  };
}

function getMissingLocationFields(config: EbayLocationConfig): string[] {
  const missing: string[] = [];
  if (!cleanOptional(config.key)) missing.push('location key');
  if (!cleanOptional(config.country)) missing.push('country');
  const hasPostal = Boolean(cleanOptional(config.postalCode));
  const hasCityState = Boolean(cleanOptional(config.city) && cleanOptional(config.stateOrProvince));
  if (!hasPostal && !hasCityState) missing.push('postal code or city/state');
  return missing;
}

function getMissingPolicyFields(config: EbayBusinessPolicyConfig): string[] {
  const missing: string[] = [];
  if (!cleanOptional(config.fulfillmentPolicyId)) missing.push('fulfillment policy');
  if (!cleanOptional(config.paymentPolicyId)) missing.push('payment policy');
  if (!cleanOptional(config.returnPolicyId)) missing.push('return policy');
  return missing;
}

function normalizeOfferLimit(limit: number): number {
  if (!Number.isFinite(limit)) return EBAY_OFFERS_MAX_PAGE_SIZE;
  return Math.max(1, Math.floor(limit));
}

function resolveApiUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${getApiBaseUrl()}${pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`}`;
}

async function readErrorPayload(response: Response): Promise<string> {
  const text = await response.text();
  if (!text) {
    return `${response.status} ${response.statusText}`;
  }

  try {
    return JSON.stringify(JSON.parse(text));
  } catch {
    return text;
  }
}

async function requestToken(body: URLSearchParams): Promise<EbayTokenResponse> {
  const response = await ebayRestFetch(`${getApiBaseUrl()}/identity/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: getBasicAuthHeader(),
    },
    body: body.toString(),
  });

  if (!response.ok) {
    throw new HttpError(response.status, `eBay token request failed: ${await readErrorPayload(response)}`, {
      service: 'ebay',
      code: 'EBAY_TOKEN_REQUEST_FAILED',
      retryable: response.status >= 500,
    });
  }

  return response.json() as Promise<EbayTokenResponse>;
}

export async function getValidUserToken(): Promise<string> {
  if (cachedUserToken && Date.now() < cachedUserToken.expiresAt) {
    return cachedUserToken.accessToken;
  }

  if (pendingUserTokenPromise) {
    return pendingUserTokenPromise;
  }

  const refreshToken = normalizeRefreshToken(requireSecret('EBAY_REFRESH_TOKEN'));
  pendingUserTokenPromise = requestToken(new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  }))
    .then((token) => {
      cachedUserToken = {
        accessToken: token.access_token,
        expiresAt: Date.now() + Math.max(60, token.expires_in - 60) * 1000,
      };
      return token.access_token;
    })
    .finally(() => {
      pendingUserTokenPromise = null;
    });

  return pendingUserTokenPromise;
}

async function getAppToken(): Promise<string> {
  if (cachedAppToken && Date.now() < cachedAppToken.expiresAt) {
    return cachedAppToken.accessToken;
  }

  if (pendingAppTokenPromise) {
    return pendingAppTokenPromise;
  }

  pendingAppTokenPromise = requestToken(new URLSearchParams({
    grant_type: 'client_credentials',
    scope: getOptionalSecret('EBAY_APP_SCOPE') ?? DEFAULT_EBAY_APP_SCOPE,
  }))
    .then((token) => {
      cachedAppToken = {
        accessToken: token.access_token,
        expiresAt: Date.now() + Math.max(60, token.expires_in - 60) * 1000,
      };
      return token.access_token;
    })
    .finally(() => {
      pendingAppTokenPromise = null;
    });

  return pendingAppTokenPromise;
}

async function ebayJsonRequest<T>(pathOrUrl: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await ebayRestFetch(resolveApiUrl(pathOrUrl), {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Accept-Language': 'en-US',
      ...(init.headers ?? {}),
    },
  });

  if (!response.ok) {
    throw new HttpError(response.status, `eBay request failed: ${await readErrorPayload(response)}`, {
      service: 'ebay',
      code: 'EBAY_HTTP_ERROR',
      retryable: response.status >= 500,
    });
  }

  return response.json() as Promise<T>;
}

function inventoryJsonHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    'Accept-Language': 'en-US',
    'Content-Type': 'application/json',
    'Content-Language': 'en-US',
  };
}

function mapTreeNodes(nodes: EbayCategoryTreeNodeResponse[] | undefined, inheritedAncestors: string[] = []): EbayCategoryTreeNode[] {
  return (nodes ?? [])
    .map((node) => {
      const id = node.category?.categoryId?.trim() ?? '';
      const name = node.category?.categoryName?.trim() ?? '';
      if (!id || !name) return null;

      const ancestorsFromNode = (node.categoryTreeNodeAncestors ?? [])
        .map((ancestor) => ancestor.categoryName?.trim() ?? '')
        .filter((value) => value.length > 0);
      const ancestors = ancestorsFromNode.length > 0 ? ancestorsFromNode : inheritedAncestors;

      return {
        id,
        name,
        path: [...ancestors, name].filter((value) => value.length > 0).join(' > '),
        level: typeof node.categoryTreeNodeLevel === 'number' ? node.categoryTreeNodeLevel : ancestors.length,
        hasChildren: Boolean(node.childCategoryTreeNodes && node.childCategoryTreeNodes.length > 0) || !node.leafCategoryTreeNode,
      } as EbayCategoryTreeNode;
    })
    .filter((item): item is EbayCategoryTreeNode => item !== null);
}

async function getDefaultCategoryTreeId(marketplaceId: string): Promise<string> {
  const normalizedMarketplace = normalizeMarketplaceId(marketplaceId);
  const cached = treeIdByMarketplace.get(normalizedMarketplace);
  if (cached) return cached;

  const token = await getAppToken();
  const response = await ebayJsonRequest<EbayCategoryTreeResponse>(
    `/commerce/taxonomy/v1/get_default_category_tree_id?marketplace_id=${encodeURIComponent(normalizedMarketplace)}`,
    token,
  );

  const treeId = response.categoryTreeId?.trim();
  if (!treeId) {
    throw new HttpError(502, 'No default eBay category tree ID was returned for the selected marketplace.', {
      service: 'ebay',
      code: 'EBAY_CATEGORY_TREE_ID_MISSING',
      retryable: false,
    });
  }

  treeIdByMarketplace.set(normalizedMarketplace, treeId);
  return treeId;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getTradingSiteId(marketplaceId: string): string {
  switch (normalizeMarketplaceId(marketplaceId)) {
    case 'EBAY_CA':
      return '2';
    case 'EBAY_GB':
      return '3';
    case 'EBAY_AU':
      return '15';
    case 'EBAY_FR':
      return '71';
    case 'EBAY_DE':
      return '77';
    case 'EBAY_IT':
      return '101';
    case 'EBAY_US':
    default:
      return '0';
  }
}

function buildPackageTypesRequestBody(): string {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<GeteBayDetailsRequest xmlns="urn:ebay:apis:eBLBaseComponents">',
    '<WarningLevel>High</WarningLevel>',
    '<DetailName>ShippingPackageDetails</DetailName>',
    '</GeteBayDetailsRequest>',
  ].join('');
}

export function extractTagValue(block: string, tagName: string): string {
  const match = block.match(new RegExp(`<${tagName}>([\\s\\S]*?)<\\/${tagName}>`, 'i'));
  return decodeXmlEntities(match?.[1]?.trim() ?? '');
}

function extractTradingErrors(xmlText: string): string {
  const errorBlocks = xmlText.match(/<Errors>[\s\S]*?<\/Errors>/gi) ?? [];
  return errorBlocks
    .map((block) => {
      const longMessage = extractTagValue(block, 'LongMessage');
      const shortMessage = extractTagValue(block, 'ShortMessage');
      const code = extractTagValue(block, 'ErrorCode');
      const message = longMessage || shortMessage || 'Unknown Trading API error';
      return code ? `${code}: ${message}` : message;
    })
    .filter(Boolean)
    .join(' | ');
}

function extractAck(xmlText: string): string {
  return extractTagValue(xmlText, 'Ack');
}

function buildSampleInventoryItemPayload(): Record<string, unknown> {
  return {
    product: {
      title: 'McIntosh MA8900 Integrated Amplifier — Resolution AV Demo',
      description:
        '<p>The McIntosh MA8900 is a premium 200-watt-per-channel integrated amplifier combining solid-state power with vacuum tube inputs. '
        + 'Features include a built-in DAC supporting PCM up to 32-bit/384kHz and DSD128, MM/MC phono stage, '
        + "and McIntosh's iconic illuminated watt meters. Listed via Resolution AV's inventory management system.</p>",
      imageUrls: [
        'https://images.crutchfieldonline.com/ImageHandler/trim/3000/1950/products/2018/45/793/g793MA8900/0.jpg',
      ],
      aspects: {
        Brand: ['McIntosh'],
        Connectivity: ['Wired'],
        Model: ['MA8900'],
        MPN: ['MA8900'],
        'Country/Region of Manufacture': ['United States'],
        Type: ['Integrated Amplifier'],
        'Power Output': ['200W per channel'],
        Impedance: ['8 ohms'],
        Color: ['Black/Silver'],
      },
      brand: 'McIntosh',
      mpn: 'MA8900',
    },
    condition: 'USED_EXCELLENT',
    conditionDescription: 'Excellent cosmetic condition. No visible scratches or wear. Original remote and manual included.',
    availability: {
      shipToLocationAvailability: { quantity: 1 },
    },
  };
}

function buildSampleOfferPayload(
  locationConfig: EbayLocationConfig | null,
  policyConfig: EbayBusinessPolicyConfig | null,
): Record<string, unknown> {
  return {
    sku: SAMPLE_SKU,
    marketplaceId: 'EBAY_US',
    format: 'FIXED_PRICE',
    availableQuantity: 1,
    categoryId: DEFAULT_EBAY_CATEGORY_ID,
    listingDescription:
      '<p>McIntosh MA8900 200W Integrated Amplifier — demo listing created by Resolution AV inventory dashboard.</p>',
    listingDuration: 'GTC',
    pricingSummary: {
      price: { value: '4999.00', currency: 'USD' },
    },
    quantityLimitPerBuyer: 1,
    includeCatalogProductDetails: false,
    ...(locationConfig?.key ? { merchantLocationKey: locationConfig.key } : {}),
    ...(policyConfig
      ? {
          listingPolicies: {
            fulfillmentPolicyId: policyConfig.fulfillmentPolicyId,
            paymentPolicyId: policyConfig.paymentPolicyId,
            returnPolicyId: policyConfig.returnPolicyId,
          },
        }
      : {}),
  };
}

function shouldUpdateOfferForPublish(
  details: EbayOfferDetails,
  locationConfig: EbayLocationConfig,
  policyConfig: EbayBusinessPolicyConfig,
): boolean {
  return details.merchantLocationKey !== locationConfig.key
    || details.listingPolicies?.fulfillmentPolicyId !== policyConfig.fulfillmentPolicyId
    || details.listingPolicies?.paymentPolicyId !== policyConfig.paymentPolicyId
    || details.listingPolicies?.returnPolicyId !== policyConfig.returnPolicyId
    || details.availableQuantity !== 1
    || details.categoryId !== DEFAULT_EBAY_CATEGORY_ID
    || details.listingDuration !== 'GTC';
}

function normalizeSku(bundle: EbayDraftPayloadBundle): string {
  const inventorySku = String(bundle.inventoryItem.sku ?? '').trim();
  const offerSku = String(bundle.offer.sku ?? '').trim();
  const resolvedSku = inventorySku || offerSku;
  if (!resolvedSku) {
    throw new HttpError(400, 'eBay push requires an inventory SKU. Fill eBay Inventory SKU before pushing.', {
      service: 'ebay',
      code: 'EBAY_SKU_REQUIRED',
      retryable: false,
    });
  }
  return resolvedSku;
}

function buildLocationBody(config: EbayLocationConfig): Record<string, unknown> {
  return {
    name: config.name || config.key,
    merchantLocationStatus: 'ENABLED',
    locationTypes: ['WAREHOUSE'],
    location: {
      address: {
        country: config.country,
        ...(config.postalCode ? { postalCode: config.postalCode } : {}),
        ...(config.city ? { city: config.city } : {}),
        ...(config.stateOrProvince ? { stateOrProvince: config.stateOrProvince } : {}),
      },
    },
  };
}

function buildLocationUpdateBody(config: EbayLocationConfig): Record<string, unknown> {
  const { merchantLocationStatus: _merchantLocationStatus, ...updateBody } = buildLocationBody(config);
  return updateBody;
}

function warehouseLocationMatchesConfig(
  location: { name?: string; locationTypes?: string[]; location?: { address?: Record<string, unknown> } },
  config: EbayLocationConfig,
): boolean {
  const address = location.location?.address ?? {};
  const expectedName = config.name || config.key;
  return String(location.name ?? '').trim() === expectedName
    && (location.locationTypes ?? []).includes('WAREHOUSE')
    && String(address.country ?? '').trim().toUpperCase() === config.country
    && String(address.postalCode ?? '').trim() === config.postalCode
    && String(address.city ?? '').trim() === config.city
    && String(address.stateOrProvince ?? '').trim() === config.stateOrProvince;
}

async function verifyWarehouseLocationPostalCode(
  token: string,
  locationUrl: string,
  config: EbayLocationConfig,
): Promise<void> {
  if (!config.postalCode) return;

  const response = await ebayRestFetch(locationUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    throw new HttpError(response.status, `getInventoryLocation ${response.status}: ${await readErrorPayload(response)}`, {
      service: 'ebay',
      code: 'EBAY_LOCATION_VERIFY_FAILED',
      retryable: response.status >= 500,
    });
  }

  const location = await response.json() as { location?: { address?: { postalCode?: string } } };
  const actualPostalCode = String(location.location?.address?.postalCode ?? '').trim();
  if (actualPostalCode !== config.postalCode) {
    throw new HttpError(502, `eBay inventory location "${config.key}" reports postal code "${actualPostalCode || '<missing>'}" after synchronization; expected "${config.postalCode}".`, {
      service: 'ebay',
      code: 'EBAY_LOCATION_POSTAL_CODE_MISMATCH',
      retryable: false,
    });
  }
}

function buildTradingSamplePayload(
  sku: string,
  locationConfig: EbayLocationConfig,
  policyConfig: EbayBusinessPolicyConfig,
): string {
  const locationLabel =
    [locationConfig.city, locationConfig.stateOrProvince].filter(Boolean).join(', ') || locationConfig.name;

  const sellerProfiles =
    policyConfig.fulfillmentPolicyId && policyConfig.paymentPolicyId && policyConfig.returnPolicyId
      ? [
          '<SellerProfiles>',
          `<SellerShippingProfile><ShippingProfileID>${escapeXml(policyConfig.fulfillmentPolicyId)}</ShippingProfileID></SellerShippingProfile>`,
          `<SellerPaymentProfile><PaymentProfileID>${escapeXml(policyConfig.paymentPolicyId)}</PaymentProfileID></SellerPaymentProfile>`,
          `<SellerReturnProfile><ReturnProfileID>${escapeXml(policyConfig.returnPolicyId)}</ReturnProfileID></SellerReturnProfile>`,
          '</SellerProfiles>',
        ].join('')
      : '';

  return [
    '<Item>',
    `<Title>${escapeXml(`Resolution AV Demo Listing ${new Date().toISOString().slice(0, 10)}`)}</Title>`,
    `<Description>${escapeXml('Resolution AV Trading API sample listing for a McIntosh MA8900 integrated amplifier.')}</Description>`,
    `<SKU>${escapeXml(sku)}</SKU>`,
    '<PrimaryCategory><CategoryID>14990</CategoryID></PrimaryCategory>',
    '<StartPrice currencyID="USD">4999.00</StartPrice>',
    '<CategoryMappingAllowed>true</CategoryMappingAllowed>',
    '<ConditionID>3000</ConditionID>',
    '<Country>US</Country>',
    '<Currency>USD</Currency>',
    '<DispatchTimeMax>3</DispatchTimeMax>',
    '<ListingDuration>GTC</ListingDuration>',
    '<ListingType>FixedPriceItem</ListingType>',
    `<Location>${escapeXml(locationLabel || 'United States')}</Location>`,
    `<PostalCode>${escapeXml(locationConfig.postalCode)}</PostalCode>`,
    '<PictureDetails><PictureURL>https://images.crutchfieldonline.com/ImageHandler/trim/3000/1950/products/2018/45/793/g793MA8900/0.jpg</PictureURL></PictureDetails>',
    '<Quantity>1</Quantity>',
    '<ItemSpecifics>',
    '<NameValueList><Name>Brand</Name><Value>McIntosh</Value></NameValueList>',
    '<NameValueList><Name>Connectivity</Name><Value>Wired</Value></NameValueList>',
    '<NameValueList><Name>Model</Name><Value>MA8900</Value></NameValueList>',
    '<NameValueList><Name>Type</Name><Value>Integrated Amplifier</Value></NameValueList>',
    '</ItemSpecifics>',
    '<ReturnPolicy>',
    '<ReturnsAcceptedOption>ReturnsAccepted</ReturnsAcceptedOption>',
    '<RefundOption>MoneyBack</RefundOption>',
    '<ReturnsWithinOption>Days_30</ReturnsWithinOption>',
    '<ShippingCostPaidByOption>Buyer</ShippingCostPaidByOption>',
    '</ReturnPolicy>',
    '<ShippingDetails>',
    '<ShippingType>Flat</ShippingType>',
    '<ShippingServiceOptions>',
    '<ShippingServicePriority>1</ShippingServicePriority>',
    '<ShippingService>ShippingMethodStandard</ShippingService>',
    '<ShippingServiceCost currencyID="USD">0.00</ShippingServiceCost>',
    '</ShippingServiceOptions>',
    '</ShippingDetails>',
    sellerProfiles,
    '</Item>',
  ].join('');
}

function buildVerifyBody(itemPayload: string): string {
  return `<?xml version="1.0" encoding="utf-8"?><VerifyAddFixedPriceItemRequest xmlns="urn:ebay:apis:eBLBaseComponents"><WarningLevel>High</WarningLevel>${itemPayload}</VerifyAddFixedPriceItemRequest>`;
}

function buildAddBody(itemPayload: string): string {
  return `<?xml version="1.0" encoding="utf-8"?><AddFixedPriceItemRequest xmlns="urn:ebay:apis:eBLBaseComponents"><WarningLevel>High</WarningLevel>${itemPayload}</AddFixedPriceItemRequest>`;
}

function buildUploadPictureXml(filename: string): string {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<UploadSiteHostedPicturesRequest xmlns="urn:ebay:apis:eBLBaseComponents">',
    `<PictureName>${escapeXml(filename)}</PictureName>`,
    '<PictureSet>Standard</PictureSet>',
    '</UploadSiteHostedPicturesRequest>',
  ].join('');
}

function validatePublishSetup(publishSetup: EbayPublishSetup, options: { requirePolicies: boolean; context: 'publishing' | 'pushing' }): void {
  const missingLocation = getMissingLocationFields(publishSetup.locationConfig);
  const missingPolicies = getMissingPolicyFields(publishSetup.policyConfig);

  if (missingLocation.length > 0) {
    const prefix = options.context === 'publishing'
      ? 'Before publishing, add eBay inventory location setup'
      : 'Before pushing to eBay, add inventory location setup';
    throw new HttpError(400, `${prefix}: ${missingLocation.join(', ')}.`, {
      service: 'ebay',
      code: 'EBAY_LOCATION_CONFIG_REQUIRED',
      retryable: false,
    });
  }

  if (options.requirePolicies && missingPolicies.length > 0) {
    const prefix = options.context === 'publishing'
      ? 'Before publishing, add eBay business policy IDs'
      : 'Before pushing to eBay, add business policy IDs';
    throw new HttpError(400, `${prefix}: ${missingPolicies.join(', ')}.`, {
      service: 'ebay',
      code: 'EBAY_POLICY_CONFIG_REQUIRED',
      retryable: false,
    });
  }
}

function resolvePolicyConfigForOffer(
  offerPayload: Record<string, unknown>,
  defaultPolicyConfig: EbayBusinessPolicyConfig,
): EbayBusinessPolicyConfig {
  const listingPolicies = offerPayload.listingPolicies;
  const listingPolicyRecord = listingPolicies && typeof listingPolicies === 'object'
    ? listingPolicies as Record<string, unknown>
    : {};

  const fulfillmentPolicyId = cleanOptional(listingPolicyRecord.fulfillmentPolicyId) || defaultPolicyConfig.fulfillmentPolicyId;
  const paymentPolicyId = cleanOptional(listingPolicyRecord.paymentPolicyId) || defaultPolicyConfig.paymentPolicyId;
  const returnPolicyId = cleanOptional(listingPolicyRecord.returnPolicyId) || defaultPolicyConfig.returnPolicyId;

  return {
    fulfillmentPolicyId,
    paymentPolicyId,
    returnPolicyId,
  };
}

function isExistingWarehouseLocationError(errorBody: unknown): boolean {
  if (!errorBody || typeof errorBody !== 'object') return false;
  const errors = (errorBody as { errors?: Array<{ errorId?: number; message?: string }> }).errors;
  return Array.isArray(errors) && errors.some((error) => {
    const message = (error.message || '').toLowerCase();
    return error.errorId === 25803 || message.includes('merchantlocationkey already exists');
  });
}

function isOfferTemporarilyUnavailable(errorBody: unknown): boolean {
  if (!errorBody || typeof errorBody !== 'object') return false;
  const errors = (errorBody as { errors?: Array<{ errorId?: number; message?: string }> }).errors;
  return Array.isArray(errors) && errors.some((error) => {
    const message = (error.message || '').toLowerCase();
    return error.errorId === 25713 || message.includes('offer is not available');
  });
}

function isInventoryUpsertTemporarilyUnavailable(errorBody: unknown): boolean {
  if (!errorBody || typeof errorBody !== 'object') return false;
  const errors = (errorBody as { errors?: Array<{ errorId?: number; message?: string }> }).errors;
  return Array.isArray(errors) && errors.some((error) => {
    const message = (error.message || '').toLowerCase();
    return error.errorId === 25604 || message.includes('product not found. please try again');
  });
}

function isFulfillmentPolicyPublishError(errorBody: unknown, responseText: string): boolean {
  const responseMessage = responseText.toLowerCase();
  const errors = (errorBody as { errors?: Array<{ message?: string }> })?.errors ?? [];
  const errorMessage = errors
    .map((error) => cleanOptional(error.message))
    .join(' ')
    .toLowerCase();

  const combined = `${responseMessage} ${errorMessage}`;
  return combined.includes('fulfillment policy')
    && (combined.includes('shipping service option') || combined.includes('shipping service'));
}

function readOfferPriceValue(offerPayload: Record<string, unknown>): { format: string; value: string; numeric: number } {
  const format = String(offerPayload.format ?? 'FIXED_PRICE').trim().toUpperCase() || 'FIXED_PRICE';
  const pricingSummary = (offerPayload.pricingSummary ?? {}) as {
    price?: { value?: unknown };
    auctionStartPrice?: { value?: unknown };
  };

  const rawValue = format === 'AUCTION'
    ? pricingSummary.auctionStartPrice?.value
    : pricingSummary.price?.value;
  const value = String(rawValue ?? '').trim();
  const numeric = Number(value);
  return { format, value, numeric };
}

export function validateEbayApprovalBundle(bundle: EbayDraftPayloadBundle): string {
  const sku = normalizeSku(bundle);
  const product = bundle.inventoryItem.product && typeof bundle.inventoryItem.product === 'object'
    ? bundle.inventoryItem.product as Record<string, unknown>
    : {};
  const title = cleanOptional(product.title);
  const imageUrls = Array.isArray(product.imageUrls)
    ? product.imageUrls.map((value) => cleanOptional(value)).filter(Boolean)
    : [];
  const availability = bundle.inventoryItem.availability && typeof bundle.inventoryItem.availability === 'object'
    ? bundle.inventoryItem.availability as Record<string, unknown>
    : {};
  const shipToLocationAvailability = availability.shipToLocationAvailability
    && typeof availability.shipToLocationAvailability === 'object'
    ? availability.shipToLocationAvailability as Record<string, unknown>
    : {};
  const quantity = Number(shipToLocationAvailability.quantity ?? bundle.offer.availableQuantity);
  const categoryId = cleanOptional(bundle.offer.categoryId);
  const secondaryCategoryId = cleanOptional(bundle.offer.secondaryCategoryId);
  const marketplaceId = cleanOptional(bundle.offer.marketplaceId);
  const format = cleanOptional(bundle.offer.format).toUpperCase();
  const listingDuration = cleanOptional(bundle.offer.listingDuration);
  const listingDescription = cleanOptional(bundle.offer.listingDescription);
  const offerPrice = readOfferPriceValue(bundle.offer);
  const missing: string[] = [];

  if (!title) missing.push('product title');
  if (!cleanOptional(bundle.inventoryItem.condition)) missing.push('condition');
  if (!Number.isInteger(quantity) || quantity < 1) missing.push('quantity');
  if (imageUrls.length === 0) missing.push('at least one image URL');
  if (!marketplaceId) missing.push('marketplace ID');
  if (!format) missing.push('listing format');
  if (!listingDuration) missing.push('listing duration');
  if (!listingDescription) missing.push('listing description');

  if (missing.length > 0) {
    throw new HttpError(400, `eBay listing is not ready to publish. Missing or invalid: ${missing.join(', ')}.`, {
      service: 'ebay',
      code: 'EBAY_LISTING_DATA_REQUIRED',
      retryable: false,
    });
  }

  if (!/^\d{3,12}$/.test(categoryId)) {
    throw new HttpError(400, `Invalid eBay Offer Category ID "${categoryId || '<empty>'}". Provide a numeric eBay category ID (for example: 14990).`, {
      service: 'ebay',
      code: 'EBAY_CATEGORY_ID_INVALID',
      retryable: false,
    });
  }

  if (secondaryCategoryId && !/^\d{3,12}$/.test(secondaryCategoryId)) {
    throw new HttpError(400, `Invalid eBay Offer Secondary Category ID "${secondaryCategoryId}". Provide a numeric eBay category ID or leave it blank.`, {
      service: 'ebay',
      code: 'EBAY_SECONDARY_CATEGORY_ID_INVALID',
      retryable: false,
    });
  }

  if (!offerPrice.value || !Number.isFinite(offerPrice.numeric) || offerPrice.numeric <= 0) {
    const fieldHint = offerPrice.format === 'AUCTION'
      ? 'eBay Offer Auction Start Price Value'
      : 'eBay Offer Price Value (or Price / Buy It Now fields)';
    throw new HttpError(400, `Invalid eBay ${offerPrice.format} price "${offerPrice.value || '<empty>'}". Set a positive price in ${fieldHint} before publishing.`, {
      service: 'ebay',
      code: 'EBAY_PRICE_INVALID',
      retryable: false,
    });
  }

  return sku;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function countFulfillmentPolicyShippingServices(policy: EbayFulfillmentPolicyResponse): number {
  return (policy.shippingOptions ?? []).reduce((total, option) => {
    const count = (option.shippingServices ?? [])
      .map((service) => cleanOptional(service.shippingServiceCode))
      .filter(Boolean)
      .length;
    return total + count;
  }, 0);
}

async function validateFulfillmentPolicyForMarketplace(
  token: string,
  marketplaceId: string,
  fulfillmentPolicyId: string,
): Promise<void> {
  const normalizedPolicyId = cleanOptional(fulfillmentPolicyId);
  if (!normalizedPolicyId) return;

  const normalizedMarketplace = normalizeMarketplaceId(marketplaceId);
  const response = await ebayRestFetch(`${getApiBaseUrl()}/sell/account/v1/fulfillment_policy/${encodeURIComponent(normalizedPolicyId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Accept-Language': 'en-US',
    },
  });

  // Some user tokens may not include sell.account policy read access.
  // In that case, skip preflight and allow publish path to continue.
  if (response.status === 401 || response.status === 403) {
    return;
  }

  if (!response.ok) {
    const errorPayloadText = await readErrorPayload(response);
    let errorPayload: { errors?: Array<{ errorId?: number; longMessage?: string; message?: string }> } = {};
    try {
      errorPayload = errorPayloadText ? JSON.parse(errorPayloadText) as typeof errorPayload : {};
    } catch {
      errorPayload = {};
    }

    const notEligible = (errorPayload.errors ?? []).some((error) =>
      error.errorId === 20403 || (error.longMessage ?? error.message ?? '').toLowerCase().includes('not eligible for business policy'));
    if (response.status === 400 && notEligible) {
      throw new HttpError(400, 'This eBay seller account is not eligible for Business Policies. Enable Business Policies in Seller Hub (or switch to an eligible seller account), then update fulfillment/payment/return policy IDs and retry.', {
        service: 'ebay',
        code: 'EBAY_BUSINESS_POLICIES_NOT_ELIGIBLE',
        retryable: false,
      });
    }

    throw new HttpError(response.status, `Unable to load eBay fulfillment policy "${normalizedPolicyId}": ${errorPayloadText}`, {
      service: 'ebay',
      code: 'EBAY_FULFILLMENT_POLICY_LOOKUP_FAILED',
      retryable: response.status >= 500,
    });
  }

  let policy: EbayFulfillmentPolicyResponse = {};
  try {
    policy = await response.json() as EbayFulfillmentPolicyResponse;
  } catch {
    policy = {};
  }

  const policyMarketplace = cleanOptional(policy.marketplaceId);
  if (policyMarketplace && normalizeMarketplaceId(policyMarketplace) !== normalizedMarketplace) {
    throw new HttpError(400, `eBay fulfillment policy "${normalizedPolicyId}" belongs to ${normalizeMarketplaceId(policyMarketplace)}, but this offer targets ${normalizedMarketplace}.`, {
      service: 'ebay',
      code: 'EBAY_FULFILLMENT_POLICY_MARKETPLACE_MISMATCH',
      retryable: false,
    });
  }

  const shippingServiceCount = countFulfillmentPolicyShippingServices(policy);
  if (shippingServiceCount < 1) {
    throw new HttpError(400, `eBay fulfillment policy "${normalizedPolicyId}" has no valid shipping service options for ${normalizedMarketplace}. Add at least one shipping service in Seller Hub > Business Policies > Shipping.`, {
      service: 'ebay',
      code: 'EBAY_FULFILLMENT_POLICY_SHIPPING_REQUIRED',
      retryable: false,
    });
  }
}

export async function callTradingApi(token: string, callName: string, body: BodyInit, siteId = '0'): Promise<string> {
  const response = await fetch(`${getApiBaseUrl()}/ws/api.dll`, {
    method: 'POST',
    headers: {
      'X-EBAY-API-CALL-NAME': callName,
      'X-EBAY-API-COMPATIBILITY-LEVEL': '1231',
      'X-EBAY-API-SITEID': siteId,
      'X-EBAY-API-IAF-TOKEN': token,
    },
    body,
    signal: AbortSignal.timeout(20_000),
  });

  const text = await response.text();
  const ack = extractAck(text);
  if (!response.ok || (ack && ack !== 'Success' && ack !== 'Warning')) {
    const message = extractTradingErrors(text) || text.slice(0, 400);
    throw new HttpError(response.status || 502, `${callName} ${response.status}: ${message}`, {
      service: 'ebay',
      code: 'EBAY_TRADING_API_FAILED',
      retryable: response.status >= 500,
    });
  }

  return text;
}

function toHumanLabel(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPackageTypes(xmlText: string): string[] {
  const detailBlocks = xmlText.match(/<ShippingPackageDetails>[\s\S]*?<\/ShippingPackageDetails>/gi) ?? [];
  const fetchedValues = detailBlocks
    .map((block) => extractTagValue(block, 'Description') || toHumanLabel(extractTagValue(block, 'ShippingPackage')))
    .map((value) => value.trim())
    .filter(Boolean);

  return Array.from(new Set([...FALLBACK_PACKAGE_TYPES, ...fetchedValues])).sort((left, right) => left.localeCompare(right));
}

async function getOffersPageWithToken(
  token: string,
  sku: string | undefined,
  limit: number,
  nextHref?: string,
): Promise<EbayOfferPage & { next?: string }> {
  let requestPath: string;
  if (nextHref) {
    requestPath = resolveApiUrl(nextHref);
  } else {
    const params = new URLSearchParams({
      limit: String(Math.min(EBAY_OFFERS_MAX_PAGE_SIZE, normalizeOfferLimit(limit))),
    });
    if (sku) params.set('sku', sku);
    requestPath = `/sell/inventory/v1/offer?${params.toString()}`;
  }

  try {
    const response = await ebayJsonRequest<{ offers?: EbayOfferResponse[]; total?: number; next?: string }>(requestPath, token);
    return {
      offers: (response.offers ?? []).map(({ listing, ...offer }) => ({
        ...offer,
        listingId: offer.listingId ?? listing?.listingId,
      })),
      total: response.total ?? 0,
      next: response.next,
    };
  } catch (error) {
    if (sku && error instanceof HttpError) {
      const message = error.message.toLowerCase();
      if (message.includes('25713') || message.includes('offer is not available')) {
        return {
          offers: [],
          total: 0,
        };
      }
    }

    throw error;
  }
}

export async function getInventoryItems(limit = 25): Promise<EbayInventoryPage> {
  const token = await getValidUserToken();
  const response = await ebayJsonRequest<{
    inventoryItems?: EbayInventoryItem[];
    total?: number;
    href?: string;
    next?: string;
  }>(`/sell/inventory/v1/inventory_item?limit=${encodeURIComponent(String(limit))}`, token);

  return {
    inventoryItems: response.inventoryItems ?? [],
    total: response.total ?? 0,
    href: response.href,
    next: response.next,
  };
}

export async function getOffers(sku?: string, limit = 25): Promise<EbayOfferPage> {
  const token = await getValidUserToken();
  return getOffersWithToken(token, sku, limit);
}

export async function getOffersWithToken(token: string, sku?: string, limit = 25): Promise<EbayOfferPage> {
  const requestedLimit = normalizeOfferLimit(limit);
  const offers: EbayOffer[] = [];
  let total = 0;
  let nextHref: string | undefined;

  while (offers.length < requestedLimit) {
    const remaining = requestedLimit - offers.length;
    const pageLimit = Math.min(remaining, EBAY_OFFERS_MAX_PAGE_SIZE);
    const page = await getOffersPageWithToken(token, sku, pageLimit, nextHref);

    total = page.total;
    if (page.offers.length === 0) break;

    offers.push(...page.offers);
    nextHref = page.next;

    if (page.offers.length < pageLimit && !nextHref) break;
    if (!nextHref) break;
    if (total > 0 && offers.length >= total) break;
  }

  return {
    offers: offers.slice(0, requestedLimit),
    total: total || offers.length,
  };
}

export async function getOffer(offerId: string): Promise<EbayOfferDetails> {
  const token = await getValidUserToken();
  return ebayJsonRequest<EbayOfferDetails>(`/sell/inventory/v1/offer/${encodeURIComponent(offerId)}`, token);
}

export async function getOffersForInventorySkus(skus: string[]): Promise<EbayOfferPage> {
  const validSkus = [...new Set(skus.map((sku) => sku.trim()).filter(Boolean))];
  if (validSkus.length === 0) return { offers: [], total: 0 };

  const token = await getValidUserToken();
  const results = await Promise.allSettled(validSkus.map((sku) => getOffersWithToken(token, sku, 1)));
  const offers: EbayOffer[] = [];

  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const offer of result.value.offers) {
      if (!offers.some((existing) => existing.offerId === offer.offerId || existing.sku === offer.sku)) {
        offers.push(offer);
      }
    }
  }

  return { offers, total: offers.length };
}

function statusRank(status?: EbayOffer['status']): number {
  if (status === 'UNPUBLISHED') return 0;
  if (status === 'PUBLISHED') return 1;
  return 2;
}

function offerRecencyRank(offer: EbayOffer): number {
  const numericId = Number(offer.listingId ?? offer.offerId ?? 0);
  return Number.isFinite(numericId) ? numericId : 0;
}

function buildPublishedListings(items: EbayInventoryItem[], offers: EbayOffer[]): EbayPublishedListing[] {
  const itemBySku = new Map(items.map((item) => [item.sku, item]));

  return offers
    .filter((offer) => offer.status === 'PUBLISHED')
    .map((offer) => {
      const item = itemBySku.get(offer.sku);
      return item ? { item, offer } : null;
    })
    .filter((listing): listing is EbayPublishedListing => listing !== null)
    .sort((left, right) => offerRecencyRank(right.offer) - offerRecencyRank(left.offer))
    .slice(0, MAX_VISIBLE_LISTINGS);
}

function buildVisibleInventoryItems(items: EbayInventoryItem[], offers: EbayOffer[]): EbayInventoryItem[] {
  const offerBySku = new Map(offers.map((offer) => [offer.sku, offer]));

  return [...items]
    .sort((left, right) => statusRank(offerBySku.get(left.sku)?.status) - statusRank(offerBySku.get(right.sku)?.status))
    .filter((item) => isValidEbaySku(item.sku));
}

function buildDashboardWarning(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return 'The eBay dashboard snapshot is temporarily unavailable.';
}

export async function getDashboardSnapshot(): Promise<EbayDashboardSnapshot> {
  try {
    const itemsPage = await getInventoryItems(100);
    const offersPage = await getOffersForInventorySkus(itemsPage.inventoryItems.map((item) => item.sku));
    const visibleItems = buildVisibleInventoryItems(itemsPage.inventoryItems, offersPage.offers);

    return {
      inventoryItems: visibleItems.slice(0, MAX_VISIBLE_LISTINGS),
      offers: offersPage.offers,
      recentListings: buildPublishedListings(visibleItems, offersPage.offers),
      total: visibleItems.length,
      warning: null,
      runtimeConfig: getRuntimeConfig(),
    };
  } catch (error) {
    return {
      inventoryItems: [],
      offers: [],
      recentListings: [],
      total: 0,
      warning: buildDashboardWarning(error),
      runtimeConfig: getRuntimeConfig(),
    };
  }
}

export async function searchEbayCategorySuggestions(
  query: string,
  marketplaceId = 'EBAY_US',
): Promise<EbayCategorySuggestion[]> {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) return [];

  const token = await getAppToken();
  const treeId = await getDefaultCategoryTreeId(marketplaceId);
  const response = await ebayJsonRequest<EbayCategorySuggestionsResponse>(
    `/commerce/taxonomy/v1/category_tree/${encodeURIComponent(treeId)}/get_category_suggestions?q=${encodeURIComponent(normalizedQuery)}`,
    token,
  );

  return (response.categorySuggestions ?? [])
    .map((node) => {
      const id = node.category?.categoryId?.trim() ?? '';
      const name = node.category?.categoryName?.trim() ?? '';
      if (!id || !name) return null;

      const ancestors = (node.categoryTreeNodeAncestors ?? [])
        .map((ancestor) => ancestor.categoryName?.trim() ?? '')
        .filter((value) => value.length > 0);

      return {
        id,
        name,
        path: [...ancestors, name].join(' > '),
        level: typeof node.categoryTreeNodeLevel === 'number' ? node.categoryTreeNodeLevel : 0,
      } as EbayCategorySuggestion;
    })
    .filter((item): item is EbayCategorySuggestion => item !== null);
}

export async function getEbayRootCategories(marketplaceId = 'EBAY_US'): Promise<EbayCategoryTreeNode[]> {
  const normalizedMarketplace = normalizeMarketplaceId(marketplaceId);
  const cached = rootNodesByMarketplace.get(normalizedMarketplace);
  if (cached) return cached;

  const token = await getAppToken();
  const treeId = await getDefaultCategoryTreeId(normalizedMarketplace);
  const response = await ebayJsonRequest<EbayCategoryTreeFullResponse>(
    `/commerce/taxonomy/v1/category_tree/${encodeURIComponent(treeId)}`,
    token,
  );
  const roots = mapTreeNodes(response.rootCategoryNode?.childCategoryTreeNodes);
  rootNodesByMarketplace.set(normalizedMarketplace, roots);
  return roots;
}

export async function getEbayChildCategories(parentCategoryId: string, marketplaceId = 'EBAY_US'): Promise<EbayCategoryTreeNode[]> {
  const normalizedMarketplace = normalizeMarketplaceId(marketplaceId);
  const normalizedParentId = parentCategoryId.trim();
  if (!normalizedParentId) return [];

  const cacheKey = `${normalizedMarketplace}:${normalizedParentId}`;
  const cached = childNodesByMarketplaceAndParent.get(cacheKey);
  if (cached) return cached;

  const token = await getAppToken();
  const treeId = await getDefaultCategoryTreeId(normalizedMarketplace);
  const response = await ebayJsonRequest<EbayCategorySubtreeResponse>(
    `/commerce/taxonomy/v1/category_tree/${encodeURIComponent(treeId)}/get_category_subtree?category_id=${encodeURIComponent(normalizedParentId)}`,
    token,
  );

  const parentNode = response.categorySubtreeNode;
  const parentName = parentNode?.category?.categoryName?.trim() ?? '';
  const children = mapTreeNodes(parentNode?.childCategoryTreeNodes, parentName ? [parentName] : []);
  childNodesByMarketplaceAndParent.set(cacheKey, children);
  return children;
}

export async function getEbayCategory(categoryId: string, marketplaceId = 'EBAY_US'): Promise<EbayCategoryTreeNode | null> {
  const normalizedMarketplace = normalizeMarketplaceId(marketplaceId);
  const normalizedCategoryId = categoryId.trim();
  if (!normalizedCategoryId) return null;

  const token = await getAppToken();
  const treeId = await getDefaultCategoryTreeId(normalizedMarketplace);
  const response = await ebayJsonRequest<EbayCategorySubtreeResponse>(
    `/commerce/taxonomy/v1/category_tree/${encodeURIComponent(treeId)}/get_category_subtree?category_id=${encodeURIComponent(normalizedCategoryId)}`,
    token,
  );

  return mapTreeNodes(response.categorySubtreeNode ? [response.categorySubtreeNode] : [])[0] ?? null;
}

function buildBusinessPolicyOption(params: {
  policyId: string;
  name: string;
  marketplaceId: string;
  description?: string;
  categoryTypes?: string[];
}): EbayBusinessPolicyOption {
  return {
    policyId: params.policyId,
    name: params.name,
    marketplaceId: params.marketplaceId,
    ...(params.description ? { description: params.description } : {}),
    ...(params.categoryTypes && params.categoryTypes.length > 0 ? { categoryTypes: params.categoryTypes } : {}),
  };
}

async function readBusinessPolicyType(
  token: string,
  marketplaceId: string,
  policyType: 'fulfillment' | 'payment' | 'return',
): Promise<EbayBusinessPolicyOption[]> {
  const normalizedMarketplace = normalizeMarketplaceId(marketplaceId);
  const endpoint = policyType === 'fulfillment'
    ? 'fulfillment_policy'
    : policyType === 'payment'
      ? 'payment_policy'
      : 'return_policy';

  const response = await fetch(
    `${getApiBaseUrl()}/sell/account/v1/${endpoint}?marketplace_id=${encodeURIComponent(normalizedMarketplace)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'Accept-Language': 'en-US',
      },
    },
  );

  // Some environments do not include sell.account scope. Keep UI functional with empty policy lists.
  if (response.status === 401 || response.status === 403) {
    return [];
  }

  if (!response.ok) {
    throw new HttpError(response.status, `Unable to load eBay ${policyType} policies: ${await readErrorPayload(response)}`, {
      service: 'ebay',
      code: 'EBAY_BUSINESS_POLICIES_LOOKUP_FAILED',
      retryable: response.status >= 500,
    });
  }

  let payload: EbayBusinessPolicyListResponse = {};
  try {
    payload = await response.json() as EbayBusinessPolicyListResponse;
  } catch {
    payload = {};
  }

  const seenIds = new Set<string>();
  const options: EbayBusinessPolicyOption[] = [];

  const addOption = (params: {
    policyId: unknown;
    name?: unknown;
    marketplaceId?: unknown;
    description?: unknown;
    categoryTypes?: unknown;
  }): void => {
    const policyId = cleanOptional(params.policyId);
    if (!policyId || seenIds.has(policyId.toLowerCase())) return;

    seenIds.add(policyId.toLowerCase());
    const name = cleanOptional(params.name) || policyId;
    const policyMarketplaceId = normalizeMarketplaceId(cleanOptional(params.marketplaceId) || normalizedMarketplace);
    const description = cleanOptional(params.description);
    const categoryTypes = Array.isArray(params.categoryTypes)
      ? params.categoryTypes.map((value) => cleanOptional(value)).filter(Boolean)
      : [];

    options.push(buildBusinessPolicyOption({
      policyId,
      name,
      marketplaceId: policyMarketplaceId,
      description: description || undefined,
      categoryTypes,
    }));
  };

  if (policyType === 'fulfillment') {
    (payload.fulfillmentPolicies ?? []).forEach((row) => {
      addOption({
        policyId: row.fulfillmentPolicyId,
        name: row.name,
        marketplaceId: row.marketplaceId,
        description: row.description,
        categoryTypes: row.categoryTypes,
      });
    });
  } else if (policyType === 'payment') {
    (payload.paymentPolicies ?? []).forEach((row) => {
      addOption({
        policyId: row.paymentPolicyId,
        name: row.name,
        marketplaceId: row.marketplaceId,
        description: row.description,
        categoryTypes: row.categoryTypes,
      });
    });
  } else {
    (payload.returnPolicies ?? []).forEach((row) => {
      addOption({
        policyId: row.returnPolicyId,
        name: row.name,
        marketplaceId: row.marketplaceId,
        description: row.description,
        categoryTypes: row.categoryTypes,
      });
    });
  }

  return options.sort((left, right) => left.name.localeCompare(right.name));
}

export async function getEbayBusinessPolicies(marketplaceId = 'EBAY_US'): Promise<EbayBusinessPoliciesByType> {
  const normalizedMarketplace = normalizeMarketplaceId(marketplaceId);

  const token = await getValidUserToken();
  const [fulfillmentPolicies, paymentPolicies, returnPolicies] = await Promise.all([
    readBusinessPolicyType(token, normalizedMarketplace, 'fulfillment'),
    readBusinessPolicyType(token, normalizedMarketplace, 'payment'),
    readBusinessPolicyType(token, normalizedMarketplace, 'return'),
  ]);

  const result: EbayBusinessPoliciesByType = {
    marketplaceId: normalizedMarketplace,
    fulfillmentPolicies,
    paymentPolicies,
    returnPolicies,
  };
  return result;
}

export async function getEbayFulfillmentPolicyDetails(policyId: string): Promise<Record<string, unknown>> {
  const normalizedPolicyId = cleanOptional(policyId);
  if (!normalizedPolicyId) {
    throw new HttpError(400, 'A fulfillment policy ID is required.', {
      service: 'ebay',
      code: 'EBAY_FULFILLMENT_POLICY_ID_REQUIRED',
      retryable: false,
    });
  }

  const token = await getValidUserToken();
  const response = await ebayRestFetch(`${getApiBaseUrl()}/sell/account/v1/fulfillment_policy/${encodeURIComponent(normalizedPolicyId)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Accept-Language': 'en-US' },
  });
  if (!response.ok) {
    throw new HttpError(response.status, `Unable to load eBay fulfillment policy "${normalizedPolicyId}": ${await readErrorPayload(response)}`, {
      service: 'ebay',
      code: 'EBAY_FULFILLMENT_POLICY_LOOKUP_FAILED',
      retryable: response.status >= 500,
    });
  }
  return await response.json() as Record<string, unknown>;
}

export async function getEbayPackageTypes(marketplaceId = 'EBAY_US'): Promise<string[]> {
  const normalizedMarketplace = normalizeMarketplaceId(marketplaceId);
  const cached = packageTypesByMarketplace.get(normalizedMarketplace);
  if (cached) return cached;

  try {
    const token = await getValidUserToken();
    const response = await fetch(`${getApiBaseUrl()}/ws/api.dll`, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml',
        'X-EBAY-API-CALL-NAME': 'GeteBayDetails',
        'X-EBAY-API-COMPATIBILITY-LEVEL': '1231',
        'X-EBAY-API-SITEID': getTradingSiteId(normalizedMarketplace),
        'X-EBAY-API-IAF-TOKEN': token,
      },
      body: buildPackageTypesRequestBody(),
    });

    if (!response.ok) {
      throw new HttpError(response.status, `eBay package type request failed: ${await readErrorPayload(response)}`, {
        service: 'ebay',
        code: 'EBAY_PACKAGE_TYPES_FAILED',
        retryable: response.status >= 500,
      });
    }

    const values = extractPackageTypes(await response.text());
    packageTypesByMarketplace.set(normalizedMarketplace, values);
    return values;
  } catch {
    const fallbackValues = [...FALLBACK_PACKAGE_TYPES];
    packageTypesByMarketplace.set(normalizedMarketplace, fallbackValues);
    return fallbackValues;
  }
}

async function upsertWarehouseLocation(token: string, config: EbayLocationConfig): Promise<void> {
  const missing = getMissingLocationFields(config);
  if (missing.length > 0) {
    throw new HttpError(400, `Missing eBay inventory location setup: ${missing.join(', ')}.`, {
      service: 'ebay',
      code: 'EBAY_LOCATION_CONFIG_REQUIRED',
      retryable: false,
    });
  }

  const locationUrl = `${getApiBaseUrl()}/sell/inventory/v1/location/${encodeURIComponent(config.key)}`;
  const existingResponse = await ebayRestFetch(locationUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (existingResponse.ok) {
    const existingLocation = await existingResponse.json() as {
      name?: string;
      locationTypes?: string[];
      location?: { address?: Record<string, unknown> };
    };
    if (warehouseLocationMatchesConfig(existingLocation, config)) {
      return;
    }

    const updateResponse = await ebayRestFetch(`${locationUrl}/update_location_details`, {
      method: 'POST',
      headers: inventoryJsonHeaders(token),
      body: JSON.stringify(buildLocationUpdateBody(config)),
    });

    if (updateResponse.ok || updateResponse.status === 204) {
      await verifyWarehouseLocationPostalCode(token, locationUrl, config);
      return;
    }

    throw new HttpError(updateResponse.status, `updateInventoryLocation ${updateResponse.status}: ${await readErrorPayload(updateResponse)}`, {
      service: 'ebay',
      code: 'EBAY_LOCATION_UPDATE_FAILED',
      retryable: updateResponse.status >= 500,
    });
  }

  if (existingResponse.status !== 404) {
    throw new HttpError(existingResponse.status, `getInventoryLocation ${existingResponse.status}: ${await readErrorPayload(existingResponse)}`, {
      service: 'ebay',
      code: 'EBAY_LOCATION_LOOKUP_FAILED',
      retryable: existingResponse.status >= 500,
    });
  }

  const createResponse = await ebayRestFetch(locationUrl, {
    method: 'POST',
    headers: inventoryJsonHeaders(token),
    body: JSON.stringify(buildLocationBody(config)),
  });

  if (createResponse.ok || createResponse.status === 204) {
    await verifyWarehouseLocationPostalCode(token, locationUrl, config);
    return;
  }

  const errorText = await createResponse.text();
  let errorBody: unknown = {};
  try {
    errorBody = errorText ? JSON.parse(errorText) : {};
  } catch {
    errorBody = {};
  }

  if (createResponse.status === 409 || isExistingWarehouseLocationError(errorBody)) {
    const updateResponse = await ebayRestFetch(`${locationUrl}/update_location_details`, {
      method: 'POST',
      headers: inventoryJsonHeaders(token),
      body: JSON.stringify(buildLocationUpdateBody(config)),
    });

    if (updateResponse.ok || updateResponse.status === 204) {
      await verifyWarehouseLocationPostalCode(token, locationUrl, config);
      return;
    }

    throw new HttpError(updateResponse.status, `updateInventoryLocation ${updateResponse.status}: ${await readErrorPayload(updateResponse)}`, {
      service: 'ebay',
      code: 'EBAY_LOCATION_UPDATE_FAILED',
      retryable: updateResponse.status >= 500,
    });
  }

  throw new HttpError(createResponse.status, `createInventoryLocation ${createResponse.status}: ${errorText || '{}'}`, {
    service: 'ebay',
    code: 'EBAY_LOCATION_UPSERT_FAILED',
    retryable: createResponse.status >= 500,
  });
}

async function upsertSampleInventoryItem(token: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(`${getApiBaseUrl()}/sell/inventory/v1/inventory_item/${encodeURIComponent(SAMPLE_SKU)}`, {
      method: 'PUT',
      headers: inventoryJsonHeaders(token),
      body: JSON.stringify(buildSampleInventoryItemPayload()),
    });

    if (response.ok) {
      return;
    }

    const errorText = await response.text();
    let errorBody: unknown = {};
    try {
      errorBody = errorText ? JSON.parse(errorText) : {};
    } catch {
      errorBody = {};
    }

    if (attempt < 2 && isInventoryUpsertTemporarilyUnavailable(errorBody)) {
      await delay(1500 * (attempt + 1));
      continue;
    }

    throw new HttpError(response.status, `createInventoryItem ${response.status}: ${errorText || '{}'}`, {
      service: 'ebay',
      code: 'EBAY_UPSERT_INVENTORY_FAILED',
      retryable: response.status >= 500,
    });
  }
}

async function createOrUpdateSampleOffer(
  token: string,
  publishSetup: EbayPublishSetup,
  offerId?: string,
): Promise<{ sku: string; offerId: string }> {
  const missingLocation = getMissingLocationFields(publishSetup.locationConfig);
  const missingPolicies = getMissingPolicyFields(publishSetup.policyConfig);
  const hasLocationConfig = missingLocation.length === 0;
  const hasPolicyConfig = missingPolicies.length === 0;

  if (hasLocationConfig) {
    await upsertWarehouseLocation(token, publishSetup.locationConfig);
  }

  if (hasPolicyConfig) {
    await validateFulfillmentPolicyForMarketplace(token, 'EBAY_US', publishSetup.policyConfig.fulfillmentPolicyId);
  }

  const payload = buildSampleOfferPayload(
    hasLocationConfig ? publishSetup.locationConfig : null,
    hasPolicyConfig ? publishSetup.policyConfig : null,
  );

  if (!offerId) {
    const createResponse = await fetch(`${getApiBaseUrl()}/sell/inventory/v1/offer`, {
      method: 'POST',
      headers: inventoryJsonHeaders(token),
      body: JSON.stringify(payload),
    });

    if (!createResponse.ok) {
      const errorText = await createResponse.text();
      let errorBody: { errors?: Array<{ errorId?: number }> } = {};
      try {
        errorBody = errorText ? JSON.parse(errorText) as { errors?: Array<{ errorId?: number }> } : {};
      } catch {
        errorBody = {};
      }

      if (createResponse.status === 409 || errorBody.errors?.some((error) => error.errorId === 25002)) {
        const existing = await getOffersWithToken(token, SAMPLE_SKU, 1);
        if (existing.offers.length > 0) {
          return createOrUpdateSampleOffer(token, publishSetup, existing.offers[0].offerId);
        }
      }

      throw new HttpError(createResponse.status, `createOffer ${createResponse.status} (marketplace=EBAY_US, categoryId=${DEFAULT_EBAY_CATEGORY_ID}): ${errorText || '{}'}`, {
        service: 'ebay',
        code: 'EBAY_CREATE_OFFER_FAILED',
        retryable: createResponse.status >= 500,
      });
    }

    const offerData = await createResponse.json() as { offerId?: string };
    return { sku: SAMPLE_SKU, offerId: offerData.offerId ?? '' };
  }

  const updateResponse = await fetch(`${getApiBaseUrl()}/sell/inventory/v1/offer/${encodeURIComponent(offerId)}`, {
    method: 'PUT',
    headers: inventoryJsonHeaders(token),
    body: JSON.stringify(payload),
  });

  if (!updateResponse.ok) {
    throw new HttpError(updateResponse.status, `updateOffer ${updateResponse.status}: ${await readErrorPayload(updateResponse)}`, {
      service: 'ebay',
      code: 'EBAY_UPDATE_OFFER_FAILED',
      retryable: updateResponse.status >= 500,
    });
  }

  return { sku: SAMPLE_SKU, offerId };
}

async function publishOfferById(
  token: string,
  offerId: string,
  context: PublishOfferContext = {},
): Promise<{ listingId: string }> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await ebayRestFetch(`${getApiBaseUrl()}/sell/inventory/v1/offer/${encodeURIComponent(offerId)}/publish/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Accept-Language': 'en-US',
      },
    });

    const responseText = await response.text();
    let publishData: { listingId?: string; errors?: Array<{ errorId?: number; domain?: string; category?: string; message?: string; longMessage?: string; parameters?: Array<{ name?: string; value?: string }> }> } = {};
    try {
      publishData = responseText ? JSON.parse(responseText) as typeof publishData : {};
    } catch {
      publishData = {};
    }

    if (!response.ok) {
      if (attempt < 2 && isOfferTemporarilyUnavailable(publishData)) {
        await delay(1500 * (attempt + 1));
        continue;
      }

      const weightError = getEbayShippingPolicyWeightError(
        (publishData.errors ?? []).map((error) => [error.message, error.longMessage].filter(Boolean).join(' ')).join(' '),
        context.fulfillmentPolicyId,
      );
      if (weightError) {
        throw new HttpError(response.status, weightError.message, {
          service: 'ebay',
          code: 'EBAY_FULFILLMENT_POLICY_WEIGHT_LIMIT',
          retryable: false,
        });
      }

      if (isFulfillmentPolicyPublishError(publishData, responseText)) {
        const marketplace = normalizeMarketplaceId(String(context.marketplaceId ?? 'EBAY_US'));
        const fulfillmentPolicyId = cleanOptional(context.fulfillmentPolicyId) || '<unknown>';
        throw new HttpError(response.status, `publishOffer ${response.status}: eBay fulfillment policy "${fulfillmentPolicyId}" for ${marketplace} has no valid shipping service options. Update that Shipping policy in Seller Hub > Business Policies, then retry publish.`, {
          service: 'ebay',
          code: 'EBAY_FULFILLMENT_POLICY_SHIPPING_REQUIRED',
          retryable: false,
        });
      }

      const firstError = publishData.errors?.[0];
      const parameters = firstError?.parameters
        ?.map((parameter) => [cleanOptional(parameter.name), cleanOptional(parameter.value)].filter(Boolean).join('='))
        .filter(Boolean)
        .join(', ');
      const details = [
        firstError?.longMessage,
        parameters ? `parameters: ${parameters}` : '',
        firstError?.domain ? `domain: ${firstError.domain}` : '',
        firstError?.category ? `category: ${firstError.category}` : '',
        firstError?.errorId ? `errorId: ${firstError.errorId}` : '',
      ].filter(Boolean).join('; ');
      throw new HttpError(response.status, `publishOffer ${response.status}: ${firstError?.message ?? (responseText || '{}')}${details ? ` (${details})` : ''}`, {
        service: 'ebay',
        code: 'EBAY_PUBLISH_OFFER_FAILED',
        retryable: response.status >= 500,
      });
    }

    if (!publishData.listingId) {
      throw new HttpError(502, 'publishOffer succeeded but eBay did not return a listingId.', {
        service: 'ebay',
        code: 'EBAY_PUBLISH_LISTING_ID_MISSING',
        retryable: false,
      });
    }

    return { listingId: publishData.listingId };
  }

  throw new HttpError(502, 'publishOffer failed after retrying temporary eBay availability errors.', {
    service: 'ebay',
    code: 'EBAY_PUBLISH_OFFER_RETRY_EXHAUSTED',
    retryable: false,
  });
}

function isInvalidLotSizePublishError(error: unknown): boolean {
  return error instanceof HttpError
    && error.code === 'EBAY_PUBLISH_OFFER_FAILED'
    && /errorId:\s*25006/i.test(error.message)
    && /LOT_SIZE/i.test(error.message);
}

async function deleteUnpublishedOffer(token: string, offerId: string): Promise<void> {
  const response = await ebayRestFetch(`${getApiBaseUrl()}/sell/inventory/v1/offer/${encodeURIComponent(offerId)}`, {
    method: 'DELETE',
    headers: inventoryJsonHeaders(token),
  });

  if (!response.ok && response.status !== 404) {
    throw new HttpError(response.status, `deleteOffer ${response.status}: ${await readErrorPayload(response)}`, {
      service: 'ebay',
      code: 'EBAY_DELETE_INVALID_OFFER_FAILED',
      retryable: response.status >= 500,
    });
  }
}

async function upsertInventoryItem(token: string, sku: string, inventoryItem: Record<string, unknown>): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await ebayRestFetch(`${getApiBaseUrl()}/sell/inventory/v1/inventory_item/${encodeURIComponent(sku)}`, {
      method: 'PUT',
      headers: inventoryJsonHeaders(token),
      body: JSON.stringify({
        ...inventoryItem,
        sku,
      }),
    });

    if (response.ok) {
      return;
    }

    const errorText = await response.text();
    let errorBody: unknown = {};
    try {
      errorBody = errorText ? JSON.parse(errorText) : {};
    } catch {
      errorBody = {};
    }

    if (attempt < 2 && isInventoryUpsertTemporarilyUnavailable(errorBody)) {
      await delay(1500 * (attempt + 1));
      continue;
    }

    throw new HttpError(response.status, `createInventoryItem ${response.status}: ${errorText || '{}'}`, {
      service: 'ebay',
      code: 'EBAY_UPSERT_INVENTORY_FAILED',
      retryable: response.status >= 500,
    });
  }
}

async function createOrUpdateOffer(
  token: string,
  sku: string,
  offerPayload: Record<string, unknown>,
  existingOfferId?: string,
): Promise<{ offerId: string; wasExistingOffer: boolean }> {
  const payload: Record<string, unknown> = {
    ...offerPayload,
    sku,
  };
  const categoryIdContext = String(payload.categoryId ?? '').trim() || '<empty>';
  const marketplaceContext = String(payload.marketplaceId ?? '').trim().toUpperCase() || 'EBAY_US';

  if (existingOfferId) {
    const updateResponse = await ebayRestFetch(`${getApiBaseUrl()}/sell/inventory/v1/offer/${encodeURIComponent(existingOfferId)}`, {
      method: 'PUT',
      headers: inventoryJsonHeaders(token),
      body: JSON.stringify(payload),
    });

    if (!updateResponse.ok) {
      throw new HttpError(updateResponse.status, `updateOffer ${updateResponse.status} (marketplace=${marketplaceContext}, categoryId=${categoryIdContext}): ${await readErrorPayload(updateResponse)}`, {
        service: 'ebay',
        code: 'EBAY_UPDATE_OFFER_FAILED',
        retryable: updateResponse.status >= 500,
      });
    }

    return { offerId: existingOfferId, wasExistingOffer: true };
  }

  const createResponse = await ebayRestFetch(`${getApiBaseUrl()}/sell/inventory/v1/offer`, {
    method: 'POST',
    headers: inventoryJsonHeaders(token),
    body: JSON.stringify(payload),
  });

  if (!createResponse.ok) {
    throw new HttpError(createResponse.status, `createOffer ${createResponse.status} (marketplace=${marketplaceContext}, categoryId=${categoryIdContext}): ${await readErrorPayload(createResponse)}`, {
      service: 'ebay',
      code: 'EBAY_CREATE_OFFER_FAILED',
      retryable: createResponse.status >= 500,
    });
  }

  const created = await createResponse.json() as { offerId?: string };
  if (!created.offerId) {
    throw new HttpError(502, 'createOffer succeeded but eBay did not return an offerId.', {
      service: 'ebay',
      code: 'EBAY_CREATE_OFFER_ID_MISSING',
      retryable: false,
    });
  }

  return { offerId: created.offerId, wasExistingOffer: false };
}

export async function createSampleListing(
  mode: 'inventory' | 'trading' | 'trading-verify',
  publishSetup?: EbayPublishSetup,
): Promise<EbaySampleListingResult> {
  const resolvedPublishSetup = publishSetup ?? getDefaultPublishSetup();

  if (mode === 'trading' || mode === 'trading-verify') {
    validatePublishSetup(resolvedPublishSetup, { requirePolicies: false, context: 'publishing' });

    if (!resolvedPublishSetup.locationConfig.postalCode.trim()) {
      throw new HttpError(400, 'Trading API listing requires a postal code in the eBay publish setup.', {
        service: 'ebay',
        code: 'EBAY_TRADING_POSTAL_CODE_REQUIRED',
        retryable: false,
      });
    }

    const token = await getValidUserToken();
    const sku = `RAVTRADING${Date.now()}`;
  const itemPayload = buildTradingSamplePayload(sku, resolvedPublishSetup.locationConfig, resolvedPublishSetup.policyConfig);
    await callTradingApi(token, 'VerifyAddFixedPriceItem', buildVerifyBody(itemPayload), getTradingSiteId('EBAY_US'));

    if (mode === 'trading-verify') {
      return { mode, sku, status: 'VERIFIED' };
    }

    const addText = await callTradingApi(token, 'AddFixedPriceItem', buildAddBody(itemPayload), getTradingSiteId('EBAY_US'));
    const listingId = extractTagValue(addText, 'ItemID');
    if (!listingId) {
      throw new HttpError(502, 'AddFixedPriceItem succeeded but eBay did not return an ItemID.', {
        service: 'ebay',
        code: 'EBAY_TRADING_ITEM_ID_MISSING',
        retryable: false,
      });
    }

    return { mode: 'trading', sku, listingId, status: 'ACTIVE' };
  }

  const token = await getValidUserToken();
  await upsertSampleInventoryItem(token);
  const existing = await getOffersWithToken(token, SAMPLE_SKU, 1);
  const result = await createOrUpdateSampleOffer(token, resolvedPublishSetup, existing.offers[0]?.offerId);
  return { mode: 'inventory', sku: result.sku, offerId: result.offerId, status: 'UNPUBLISHED' };
}

export async function publishSampleDraftListing(
  publishSetup?: EbayPublishSetup,
): Promise<{ sku: string; offerId: string; listingId: string }> {
  const resolvedPublishSetup = publishSetup ?? getDefaultPublishSetup();
  validatePublishSetup(resolvedPublishSetup, { requirePolicies: true, context: 'publishing' });

  const token = await getValidUserToken();
  await upsertSampleInventoryItem(token);
  const existing = await getOffersWithToken(token, SAMPLE_SKU, 1);
  const { offerId, sku } = await createOrUpdateSampleOffer(token, resolvedPublishSetup, existing.offers[0]?.offerId);
  const details = await getOffer(offerId);

  if (shouldUpdateOfferForPublish(details, resolvedPublishSetup.locationConfig, resolvedPublishSetup.policyConfig)) {
    await createOrUpdateSampleOffer(token, resolvedPublishSetup, offerId);
  }

  const { listingId } = await publishOfferById(token, offerId, {
    marketplaceId: 'EBAY_US',
    fulfillmentPolicyId: resolvedPublishSetup.policyConfig.fulfillmentPolicyId,
  });
  return { sku, offerId, listingId };
}

export async function pushApprovalBundleToEbay(
  bundle: EbayDraftPayloadBundle,
  publishSetup?: EbayPublishSetup,
): Promise<EbayApprovalPushResult> {
  const resolvedPublishSetup = publishSetup ?? getDefaultPublishSetup();
  validatePublishSetup(resolvedPublishSetup, { requirePolicies: false, context: 'pushing' });
  const resolvedPolicyConfig = resolvePolicyConfigForOffer(bundle.offer, resolvedPublishSetup.policyConfig);
  const missingPolicies = getMissingPolicyFields(resolvedPolicyConfig);
  if (missingPolicies.length > 0) {
    throw new HttpError(400, `Before pushing to eBay, set policy IDs for this listing (or configure defaults): ${missingPolicies.join(', ')}.`, {
      service: 'ebay',
      code: 'EBAY_POLICY_CONFIG_REQUIRED',
      retryable: false,
    });
  }

  const sku = validateEbayApprovalBundle(bundle);
  requirePreparedEbayImageUrls(bundle.inventoryItem);
  const token = await getValidUserToken();
  await upsertWarehouseLocation(token, resolvedPublishSetup.locationConfig);
  await upsertInventoryItem(token, sku, bundle.inventoryItem);

  const existingOffers = await getOffersWithToken(token, sku, 1);
  const existingOffer = existingOffers.offers[0];
  const categoryId = String(bundle.offer.categoryId ?? '').trim();

  const secondaryCategoryId = String(bundle.offer.secondaryCategoryId ?? '').trim();
  const offerPayload: Record<string, unknown> = {
    ...bundle.offer,
    sku,
    marketplaceId: String(bundle.offer.marketplaceId ?? 'EBAY_US').trim().toUpperCase() || 'EBAY_US',
    categoryId,
    secondaryCategoryId: secondaryCategoryId || undefined,
    merchantLocationKey: resolvedPublishSetup.locationConfig.key,
    listingPolicies: {
      fulfillmentPolicyId: resolvedPolicyConfig.fulfillmentPolicyId,
      paymentPolicyId: resolvedPolicyConfig.paymentPolicyId,
      returnPolicyId: resolvedPolicyConfig.returnPolicyId,
    },
  };

  await validateFulfillmentPolicyForMarketplace(
    token,
    String(offerPayload.marketplaceId ?? 'EBAY_US'),
    resolvedPolicyConfig.fulfillmentPolicyId,
  );

  const { offerId, wasExistingOffer } = await createOrUpdateOffer(token, sku, offerPayload, existingOffer?.offerId);

  if (existingOffer?.listingId && existingOffer.status === 'PUBLISHED') {
    return {
      sku,
      offerId,
      listingId: existingOffer.listingId,
      wasExistingOffer,
    };
  }

  const publishContext = {
    marketplaceId: String(offerPayload.marketplaceId ?? 'EBAY_US'),
    fulfillmentPolicyId: resolvedPolicyConfig.fulfillmentPolicyId,
  };

  try {
    const { listingId } = await publishOfferById(token, offerId, publishContext);
    return { sku, offerId, listingId, wasExistingOffer };
  } catch (error) {
    if (!existingOffer || !isInvalidLotSizePublishError(error)) {
      throw error;
    }

    await deleteUnpublishedOffer(token, offerId);
    const replacement = await createOrUpdateOffer(token, sku, offerPayload);
    const { listingId } = await publishOfferById(token, replacement.offerId, publishContext);
    return {
      sku,
      offerId: replacement.offerId,
      listingId,
      wasExistingOffer: replacement.wasExistingOffer,
    };
  }
}

export async function uploadImageToEbayHostedPictures(
  filename: string,
  mimeType: string,
  file: string,
): Promise<EbayUploadedImageResult> {
  const normalizedName = normalizeProductImageFilename(filename);
  const normalizedMimeType = mimeType.trim() || 'image/jpeg';
  const normalizedFile = file.trim();

  if (!normalizedName || !normalizedFile) {
    throw new HttpError(400, 'filename and file are required', {
      service: 'ebay',
      code: 'INVALID_IMAGE_UPLOAD_PAYLOAD',
      retryable: false,
    });
  }

  const token = await getValidUserToken();
  const formData = new FormData();
  formData.append('XML Payload', buildUploadPictureXml(normalizedName));
  formData.append('image', new Blob([Buffer.from(normalizedFile, 'base64')], { type: normalizedMimeType }), normalizedName);

  const responseText = await callTradingApi(token, 'UploadSiteHostedPictures', formData, '0');
  const url = extractTagValue(responseText, 'FullURL') || extractTagValue(responseText, 'PictureURL');
  if (!url) {
    throw new HttpError(502, 'eBay uploaded the image but did not return a hosted picture URL.', {
      service: 'ebay',
      code: 'EBAY_HOSTED_PICTURE_URL_MISSING',
      retryable: false,
    });
  }

  return { url };
}
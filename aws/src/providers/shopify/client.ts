import { HttpError } from '../../shared/errors.js';
import type { ShopifyShippingInspection, ShopifyShippingUpdate } from '../../shared/contracts/shopifyShipping.js';
import { SHOPIFY_SHIPPING_DIMENSION_KEYS } from '../../shared/contracts/shopifyShipping.js';
import { parseShopifyUnitCost, SHOPIFY_UNIT_COST_CURRENCY } from '../../shared/contracts/shopifyUnitCost.js';
import { hasSoldArchiveTag, SHOPIFY_SOLD_ARCHIVE_TAG } from '../../shared/contracts/shopifySoldArchive.js';
import { logInfo } from '../../shared/logging.js';
import { normalizeProductImageFilename } from '../../shared/imageNaming.js';
import { getOptionalSecret, requireSecret } from '../../shared/secrets.js';

export type ShopifyWebhookTopic =
  | 'ORDERS_UPDATED'
  | 'REFUNDS_CREATE'
  | 'DISPUTES_CREATE'
  | 'DISPUTES_UPDATE'
  | 'RETURNS_APPROVE';

export type ShopifyWebhookSubscriptionKey =
  | 'ORDERS_PAID'
  | 'ORDERS_CANCELLED'
  | 'REFUNDS_CREATE'
  | 'DISPUTES_CREATE'
  | 'DISPUTES_UPDATE'
  | 'RETURNS_PROCESS';

export interface ShopifyWebhookSubscriptionConfig {
  key: ShopifyWebhookSubscriptionKey;
  topic: ShopifyWebhookTopic;
  callbackPath: string;
}

export interface ShopifyWebhookSubscriptionRecord {
  id: string;
  topic: ShopifyWebhookTopic;
  callbackUrl: string;
}

export interface ShopifyWebhookRegistrationResult {
  created: ShopifyWebhookSubscriptionRecord[];
  existing: ShopifyWebhookSubscriptionRecord[];
}

const SHOPIFY_WEBHOOK_SUBSCRIPTIONS: ShopifyWebhookSubscriptionConfig[] = [
  { key: 'ORDERS_PAID', topic: 'ORDERS_UPDATED', callbackPath: '/api/hooks/shopify/orders-paid' },
  { key: 'ORDERS_CANCELLED', topic: 'ORDERS_UPDATED', callbackPath: '/api/hooks/shopify/orders-cancelled' },
  { key: 'REFUNDS_CREATE', topic: 'REFUNDS_CREATE', callbackPath: '/api/hooks/shopify/refunds-create' },
  { key: 'DISPUTES_CREATE', topic: 'DISPUTES_CREATE', callbackPath: '/api/hooks/shopify/disputes-create' },
  { key: 'DISPUTES_UPDATE', topic: 'DISPUTES_UPDATE', callbackPath: '/api/hooks/shopify/disputes-update' },
  { key: 'RETURNS_PROCESS', topic: 'RETURNS_APPROVE', callbackPath: '/api/hooks/shopify/returns-process' },
];

/**
 * Maps internal topic representation to Shopify's GraphQL WebhookSubscriptionTopic enum.
 * Shopify uses UPPER_SNAKE_CASE format (e.g., 'ORDERS_PAID').
 */
function mapToShopifyWebhookTopic(topic: ShopifyWebhookTopic): string {
  // The internal format already matches Shopify's GraphQL enum format
  return topic;
}

/**
 * Maps Shopify's WebhookSubscriptionTopic back to our internal representation.
 */
function mapFromShopifyWebhookTopic(shopifyTopic: string): ShopifyWebhookTopic | null {
  const validTopics: Record<string, ShopifyWebhookTopic> = {
    'ORDERS_UPDATED': 'ORDERS_UPDATED',
    'REFUNDS_CREATE': 'REFUNDS_CREATE',
    'DISPUTES_CREATE': 'DISPUTES_CREATE',
    'DISPUTES_UPDATE': 'DISPUTES_UPDATE',
    'RETURNS_APPROVE': 'RETURNS_APPROVE',
  };
  return validTopics[shopifyTopic] ?? null;
}

export async function getCurrentShopifyAccessScopes(): Promise<string[]> {
  const data = await graphQlRequest<{
    currentAppInstallation: {
      accessScopes: Array<{ handle?: string | null }>;
    } | null;
  }>(
    `query CurrentShopifyAccessScopes {
      currentAppInstallation {
        accessScopes {
          handle
        }
      }
    }`,
    {},
  );

  return (data.currentAppInstallation?.accessScopes ?? [])
    .map((scope) => scope.handle?.trim() ?? '')
    .filter((scope): scope is string => scope.length > 0);
}

export interface ShopifyProductRecord {
  id: number;
  title: string;
  body_html?: string;
  vendor?: string;
  product_type?: string;
  handle?: string;
  published_at?: string | null;
  published_scope?: string;
  template_suffix?: string | null;
  tags?: string;
  status?: 'active' | 'draft' | 'archived';
  options?: Array<{
    id?: number;
    name: string;
    position?: number;
    values: string[];
  }>;
  variants?: Array<{
    id?: number;
    title?: string;
    position?: number;
    price: string;
    compare_at_price?: string | null;
    sku?: string;
    barcode?: string;
    inventory_quantity?: number;
    inventory_management?: string;
    inventory_policy?: string;
    fulfillment_service?: string;
    taxable?: boolean;
    requires_shipping?: boolean;
    weight?: number;
    weight_unit?: string;
    option1?: string | null;
    option2?: string | null;
    option3?: string | null;
  }>;
  images?: Array<{
    id?: number;
    src: string;
    alt?: string;
    position?: number;
    variant_ids?: number[];
  }>;
  metafields?: Array<{
    id?: number;
    namespace: string;
    key: string;
    type: string;
    value: string;
  }>;
  created_at: string;
  updated_at: string;
}

export interface ShopifyTaxonomyCategoryMatch {
  id: string;
  fullName: string;
  name: string;
  isLeaf: boolean;
}

export interface ShopifyTaxonomyAttributeValue {
  id: string;
  name: string;
}

export interface ShopifyTaxonomyMeasurementOption {
  key: string;
  value: string;
}

export type ShopifyTaxonomyCategoryAttribute =
  | { id: string; name: string; type: 'choice'; values: ShopifyTaxonomyAttributeValue[] }
  | { id: string; name: string; type: 'measurement'; options: ShopifyTaxonomyMeasurementOption[] }
  | { id: string; name: string; type: 'text' };

export interface ShopifyCollectionMatch {
  id: string;
  title: string;
  handle: string;
  isSmartCollection?: boolean;
  // Smart collection membership rules, which Shopify applies automatically when a product is saved.
  appliedDisjunctively?: boolean;
  rules?: ShopifyCollectionRule[];
}

export interface ShopifyCollectionRule {
  column: string;
  relation: string;
  condition: string;
}

export interface ShopifyUnifiedProductResult {
  id: number;
  adminGraphqlApiId: string;
  title: string;
  handle?: string | null;
  status?: string | null;
  onlineStoreUrl?: string | null;
  warnings?: string[];
}

type ShopifyGraphQlProductStatus = 'ACTIVE' | 'ARCHIVED' | 'DRAFT';
type ShopifyGraphQlInventoryPolicy = 'CONTINUE' | 'DENY';
type ShopifyGraphQlWeightUnit = 'GRAMS' | 'KILOGRAMS' | 'OUNCES' | 'POUNDS';

export interface ShopifyUnifiedProductSetIdentifier {
  id?: string;
  handle?: string;
}

export interface ShopifyUnifiedProductSetFileInput {
  originalSource: string;
  alt?: string;
  contentType: 'IMAGE';
}

export interface ShopifyUnifiedProductSetOptionValueInput {
  name: string;
}

export interface ShopifyUnifiedProductSetOptionInput {
  name: string;
  position?: number;
  values?: ShopifyUnifiedProductSetOptionValueInput[];
}

export interface ShopifyUnifiedVariantOptionValueInput {
  optionName: string;
  name: string;
}

export interface ShopifyUnifiedInventoryItemInput {
  sku?: string;
  tracked?: boolean;
  requiresShipping?: boolean;
  countryCodeOfOrigin?: string;
  harmonizedSystemCode?: string;
  cost?: string;
  measurement?: {
    weight: {
      value: number;
      unit: ShopifyGraphQlWeightUnit;
    };
  };
}

export interface ShopifyUnifiedProductSetVariantInput {
  optionValues: ShopifyUnifiedVariantOptionValueInput[];
  price?: string;
  sku?: string;
  barcode?: string;
  position?: number;
  compareAtPrice?: string;
  inventoryPolicy?: ShopifyGraphQlInventoryPolicy;
  inventoryItem?: ShopifyUnifiedInventoryItemInput;
  taxable?: boolean;
}

export interface ShopifyUnifiedProductSetInput {
  title?: string;
  descriptionHtml?: string;
  vendor?: string;
  productType?: string;
  handle?: string;
  status?: ShopifyGraphQlProductStatus;
  tags?: string[];
  templateSuffix?: string;
  category?: string;
  seo?: { title?: string; description?: string };
  collectionsToJoin?: string[];
  files?: ShopifyUnifiedProductSetFileInput[];
  metafields?: ShopifyProductRecord['metafields'];
  productOptions?: ShopifyUnifiedProductSetOptionInput[];
  variants?: ShopifyUnifiedProductSetVariantInput[];
}

export interface ShopifyUnifiedProductSetRequest {
  input: ShopifyUnifiedProductSetInput;
  synchronous: true;
  identifier?: ShopifyUnifiedProductSetIdentifier;
}

export interface ShopifyUnifiedUpsertWithCollectionsResult {
  product: ShopifyUnifiedProductResult;
  collectionFailures: string[];
}

function ensureConditionMetafieldInRequest(request: ShopifyUnifiedProductSetRequest): ShopifyUnifiedProductSetRequest {
  const existingMetafields = request.input.metafields ?? [];
  type ShopifyUnifiedMetafield = NonNullable<ShopifyUnifiedProductSetInput['metafields']>[number];
  const deduped = new Map<string, ShopifyUnifiedMetafield>();

  deduped.set('custom:condition', {
    namespace: 'custom',
    key: 'condition',
    type: 'single_line_text_field',
    value: 'Pre-Owned',
  });

  existingMetafields.forEach((metafield) => {
    const namespace = metafield?.namespace?.trim();
    const key = metafield?.key?.trim();
    const type = metafield?.type?.trim();
    const value = metafield?.value?.trim();
    if (!namespace || !key || !type || !value) return;

    deduped.set(`${namespace.toLowerCase()}:${key.toLowerCase()}`, {
      ...metafield,
      namespace,
      key,
      type,
      value,
    });
  });

  return {
    ...request,
    input: {
      ...request.input,
      metafields: Array.from(deduped.values()),
    },
  };
}

function ensureValidUnitCostsInRequest(request: ShopifyUnifiedProductSetRequest): ShopifyUnifiedProductSetRequest {
  const variants = request.input.variants;
  if (!variants?.some((variant) => variant.inventoryItem?.cost !== undefined)) return request;

  return {
    ...request,
    input: {
      ...request.input,
      variants: variants.map((variant) => {
        const rawCost = variant.inventoryItem?.cost;
        if (rawCost === undefined || !variant.inventoryItem) return variant;

        const parsed = parseShopifyUnitCost(rawCost);
        if (parsed.error) {
          throw new HttpError(400, `Shopify unit cost "${String(rawCost).trim()}" is invalid. ${parsed.error} No changes made.`, {
            service: 'shopify',
            code: 'INVALID_SHOPIFY_UNIT_COST',
            retryable: false,
          });
        }

        const inventoryItem = { ...variant.inventoryItem };
        if (parsed.cost) inventoryItem.cost = parsed.cost;
        else delete inventoryItem.cost;
        return { ...variant, inventoryItem };
      }),
    },
  };
}

// A failed or mismatched readback must never fail the publish: the product is already saved and its ID must reach the record.
async function verifyVariantUnitCosts(productGid: string, request: ShopifyUnifiedProductSetRequest): Promise<string[]> {
  const expected = (request.input.variants ?? []).flatMap((variant) => (
    variant.inventoryItem?.cost === undefined ? [] : [{ sku: variant.sku?.trim() || variant.inventoryItem.sku?.trim() || '', cost: variant.inventoryItem.cost }]
  ));
  if (expected.length === 0) return [];

  try {
    const data = await graphQlRequest<{
      product: {
        variants: {
          nodes: Array<{
            sku?: string | null;
            inventoryItem: { unitCost: { amount: string; currencyCode: string } | null } | null;
          }>;
        };
      } | null;
    }>(
      `query ReadVariantUnitCosts($id: ID!) {
        product(id: $id) {
          variants(first: 100) {
            nodes {
              sku
              inventoryItem { unitCost { amount currencyCode } }
            }
          }
        }
      }`,
      { id: productGid },
    );
    const nodes = data.product?.variants.nodes ?? [];
    return expected.flatMap(({ sku, cost }) => {
      const label = sku ? `SKU ${sku}` : 'the product variant';
      const node = sku ? nodes.find((candidate) => (candidate.sku ?? '').trim() === sku) : (nodes.length === 1 ? nodes[0] : undefined);
      const unitCost = node?.inventoryItem?.unitCost;
      if (!unitCost) return [`Shopify unit cost for ${label} could not be confirmed after publish (expected ${cost} ${SHOPIFY_UNIT_COST_CURRENCY}).`];
      if (unitCost.currencyCode !== SHOPIFY_UNIT_COST_CURRENCY) {
        return [`Shopify unit cost for ${label} is stored in ${unitCost.currencyCode}, not ${SHOPIFY_UNIT_COST_CURRENCY}; verify the store currency (sent ${cost}, read ${unitCost.amount}).`];
      }
      return Number(unitCost.amount) === Number(cost)
        ? []
        : [`Shopify unit cost for ${label} read back as ${unitCost.amount} ${unitCost.currencyCode} instead of ${cost}.`];
    });
  } catch (error) {
    return [`Shopify unit cost could not be read back after publish: ${error instanceof Error ? error.message : String(error)}`];
  }
}

interface ShopifyStagedUploadParameter {
  name: string;
  value: string;
}

interface ShopifyStagedUploadTarget {
  url: string;
  resourceUrl: string;
  parameters: ShopifyStagedUploadParameter[];
}

export interface ShopifyUploadedImageResult {
  id: string;
  url: string;
}

interface ShopifyProductsResponse {
  products: ShopifyProductRecord[];
}

interface ShopifyGraphQlError {
  message?: string;
}

interface ShopifyGraphQlResponse<TData> {
  data?: TData;
  errors?: ShopifyGraphQlError[];
}

function getShopifyWebhookBaseUrl(): string {
  // The callback paths already start with /api, so a base URL that ends in /api (as in .env.example) must not double it.
  const baseUrl = requireSecret('SHOPIFY_WEBHOOK_BASE_URL').trim().replace(/\/+$/, '').replace(/\/api$/i, '');
  if (!/^https:\/\//i.test(baseUrl)) {
    throw new HttpError(500, 'Shopify webhook base URL must use HTTPS.', {
      service: 'shopify',
      code: 'SHOPIFY_WEBHOOK_BASE_URL_INVALID',
      retryable: false,
    });
  }

  return baseUrl;
}

function buildShopifyWebhookCallbackUrl(callbackPath: string): string {
  const normalizedPath = callbackPath.startsWith('/') ? callbackPath : `/${callbackPath}`;
  return `${getShopifyWebhookBaseUrl()}${normalizedPath}`;
}

export function parseShopifyNumericId(value: string | number): number {
  if (typeof value === 'number') return value;

  const match = value.match(/\/(\d+)(?:\?.*)?$/);
  if (!match) {
    throw new Error(`Unable to parse Shopify product ID from "${value}".`);
  }

  return Number(match[1]);
}

export function toShopifyProductGid(productId: number): string {
  return `gid://shopify/Product/${productId}`;
}

export async function graphQlRequest<TData>(
  query: string,
  variables?: Record<string, unknown>,
  onApiVersion?: (version: string | null) => void,
): Promise<TData> {
  const storeDomain = requireSecret('SHOPIFY_STORE_DOMAIN');
  const accessToken = requireSecret('SHOPIFY_ACCESS_TOKEN');
  const response = await fetch(`https://${storeDomain}/admin/api/2024-04/graphql.json`, {
    method: 'POST',
    headers: {
      'X-Shopify-Access-Token': accessToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });

  const body = await response.json().catch(() => ({})) as ShopifyGraphQlResponse<TData>;
  if (!response.ok) {
    throw new HttpError(response.status, 'Shopify GraphQL request failed.', {
      service: 'shopify',
      code: 'SHOPIFY_GRAPHQL_HTTP_ERROR',
      retryable: response.status >= 500,
    });
  }

  const graphQlErrors = body.errors ?? [];
  if (graphQlErrors.length > 0) {
    const message = graphQlErrors
      .map((error) => error.message?.trim())
      .filter(Boolean)
      .join('; ');
    throw new HttpError(502, message || 'Shopify GraphQL request failed.', {
      service: 'shopify',
      code: 'SHOPIFY_GRAPHQL_ERROR',
      retryable: false,
    });
  }

  if (!body.data) {
    throw new HttpError(502, 'Shopify GraphQL request returned no data.', {
      service: 'shopify',
      code: 'SHOPIFY_GRAPHQL_EMPTY_DATA',
      retryable: false,
    });
  }

  onApiVersion?.(response.headers.get('x-shopify-api-version'));
  return body.data;
}

export function getRequiredShopifyWebhookSubscriptions(): ShopifyWebhookSubscriptionConfig[] {
  return [...SHOPIFY_WEBHOOK_SUBSCRIPTIONS];
}

export function getRequiredShopifyWebhookCallbackUrl(key: ShopifyWebhookSubscriptionKey): string {
  const subscription = SHOPIFY_WEBHOOK_SUBSCRIPTIONS.find((item) => item.key === key);
  if (!subscription) {
    throw new HttpError(500, `Unsupported Shopify webhook key: ${key}`, {
      service: 'shopify',
      code: 'SHOPIFY_WEBHOOK_TOPIC_UNSUPPORTED',
      retryable: false,
    });
  }

  return buildShopifyWebhookCallbackUrl(subscription.callbackPath);
}

export async function listWebhookSubscriptions(): Promise<ShopifyWebhookSubscriptionRecord[]> {
  const data = await graphQlRequest<{
    webhookSubscriptions: {
      edges: Array<{
        node: {
          id: string;
          topic: string;
          endpoint?: {
            __typename: string;
            callbackUrl?: string | null;
          } | null;
        };
      }>;
    };
  }>(
    `query ListWebhookSubscriptions($first: Int!) {
      webhookSubscriptions(first: $first) {
        edges {
          node {
            id
            topic
            endpoint {
              __typename
              ... on WebhookHttpEndpoint {
                callbackUrl
              }
            }
          }
        }
      }
    }`,
    { first: 50 },
  );

  return (data.webhookSubscriptions.edges ?? [])
    .map((edge) => {
      const callbackUrl = edge.node.endpoint?.__typename === 'WebhookHttpEndpoint'
        ? edge.node.endpoint.callbackUrl?.trim() ?? ''
        : '';
      if (!edge.node.id || !edge.node.topic || !callbackUrl) {
        return null;
      }

      const topic = mapFromShopifyWebhookTopic(edge.node.topic);
      if (!topic) {
        return null;
      }

      return {
        id: edge.node.id,
        topic,
        callbackUrl,
      } satisfies ShopifyWebhookSubscriptionRecord;
    })
    .filter((subscription): subscription is ShopifyWebhookSubscriptionRecord => subscription !== null);
}

export async function registerWebhookSubscription(topic: ShopifyWebhookTopic, callbackUrl: string): Promise<ShopifyWebhookSubscriptionRecord> {
  const shopifyTopic = mapToShopifyWebhookTopic(topic);
  const data = await graphQlRequest<{
    webhookSubscriptionCreate: {
      webhookSubscription: {
        id: string;
        topic: string;
        endpoint?: {
          __typename: string;
          callbackUrl?: string | null;
        } | null;
      } | null;
      userErrors: Array<{ message: string }>;
    };
  }>(
    `mutation RegisterWebhookSubscription($topic: WebhookSubscriptionTopic!, $callbackUrl: URL!) {
      webhookSubscriptionCreate(
        topic: $topic
        webhookSubscription: {
          callbackUrl: $callbackUrl,
          format: JSON
        }
      ) {
        webhookSubscription {
          id
          topic
          endpoint {
            __typename
            ... on WebhookHttpEndpoint {
              callbackUrl
            }
          }
        }
        userErrors {
          message
        }
      }
    }`,
    { topic: shopifyTopic, callbackUrl },
  );

  const userErrors = data.webhookSubscriptionCreate.userErrors ?? [];
  if (userErrors.length > 0) {
    const message = userErrors.map((error) => error.message?.trim()).filter(Boolean).join('; ');
    throw new HttpError(502, message || 'Shopify rejected webhook registration.', {
      service: 'shopify',
      code: 'SHOPIFY_WEBHOOK_REGISTRATION_FAILED',
      retryable: false,
    });
  }

  const subscription = data.webhookSubscriptionCreate.webhookSubscription;
  const createdCallbackUrl = subscription?.endpoint?.__typename === 'WebhookHttpEndpoint'
    ? subscription.endpoint.callbackUrl?.trim() ?? ''
    : '';
  if (!subscription?.id || !subscription.topic || !createdCallbackUrl) {
    throw new HttpError(502, 'Shopify webhook registration returned no subscription.', {
      service: 'shopify',
      code: 'SHOPIFY_WEBHOOK_REGISTRATION_EMPTY',
      retryable: false,
    });
  }

  const mappedTopic = mapFromShopifyWebhookTopic(subscription.topic);
  if (!mappedTopic) {
    throw new HttpError(502, 'Shopify webhook registration returned unsupported topic.', {
      service: 'shopify',
      code: 'SHOPIFY_WEBHOOK_TOPIC_UNSUPPORTED',
      retryable: false,
    });
  }

  return {
    id: subscription.id,
    topic: mappedTopic,
    callbackUrl: createdCallbackUrl,
  };
}

export async function deleteWebhookSubscription(id: string): Promise<void> {
  const data = await graphQlRequest<{
    webhookSubscriptionDelete: {
      deletedWebhookSubscriptionId: string | null;
      userErrors: Array<{ message: string }>;
    };
  }>(
    `mutation DeleteWebhookSubscription($id: ID!) {
      webhookSubscriptionDelete(id: $id) {
        deletedWebhookSubscriptionId
        userErrors {
          message
        }
      }
    }`,
    { id },
  );

  const userErrors = data.webhookSubscriptionDelete.userErrors ?? [];
  if (userErrors.length > 0) {
    const message = userErrors.map((error) => error.message?.trim()).filter(Boolean).join('; ');
    throw new HttpError(502, message || 'Shopify rejected webhook deletion.', {
      service: 'shopify',
      code: 'SHOPIFY_WEBHOOK_DELETE_FAILED',
      retryable: false,
    });
  }

  if (!data.webhookSubscriptionDelete.deletedWebhookSubscriptionId) {
    throw new HttpError(502, 'Shopify webhook deletion returned no subscription id.', {
      service: 'shopify',
      code: 'SHOPIFY_WEBHOOK_DELETE_EMPTY',
      retryable: false,
    });
  }
}

export async function ensureRequiredWebhookSubscriptions(): Promise<ShopifyWebhookRegistrationResult> {
  const existingSubscriptions = await listWebhookSubscriptions();
  const created: ShopifyWebhookSubscriptionRecord[] = [];
  const existing: ShopifyWebhookSubscriptionRecord[] = [];

  for (const subscription of SHOPIFY_WEBHOOK_SUBSCRIPTIONS) {
    const callbackUrl = buildShopifyWebhookCallbackUrl(subscription.callbackPath);
    const match = existingSubscriptions.find((item) => item.topic === subscription.topic && item.callbackUrl === callbackUrl);
    if (match) {
      existing.push(match);
      continue;
    }

    created.push(await registerWebhookSubscription(subscription.topic, callbackUrl));
  }

  return { created, existing };
}

export async function getProducts(limit = 50): Promise<ShopifyProductRecord[]> {
  const storeDomain = requireSecret('SHOPIFY_STORE_DOMAIN');
  const accessToken = requireSecret('SHOPIFY_ACCESS_TOKEN');
  const url = new URL(`https://${storeDomain}/admin/api/2024-04/products.json`);
  url.searchParams.set('limit', String(limit));

  const response = await fetch(url, {
    headers: {
      'X-Shopify-Access-Token': accessToken,
      'Content-Type': 'application/json',
    },
  });

  const body = await response.json().catch(() => ({})) as ShopifyProductsResponse & { errors?: string };
  if (!response.ok) {
    throw new HttpError(response.status, `Shopify API error: HTTP ${response.status} on /products.json`, {
      service: 'shopify',
      code: 'SHOPIFY_HTTP_ERROR',
      retryable: response.status >= 500,
    });
  }

  return body.products ?? [];
}

export async function findLatestProductByTitleOrHandle(
  params: {
    title?: string;
    handle?: string;
    /** Two items can share a title, so only a product already carrying this SKU is the same listing. */
    sku?: string;
    maxPages?: number;
  },
): Promise<ShopifyProductRecord | null> {
  const normalizedTitle = params.title?.trim().toLowerCase() ?? '';
  const normalizedHandle = params.handle?.trim().toLowerCase() ?? '';
  const maxPages = Number.isFinite(params.maxPages) && (params.maxPages ?? 0) > 0
    ? Math.trunc(Number(params.maxPages))
    : 40;

  const normalizedSku = params.sku?.trim().toLowerCase() ?? '';

  if (!normalizedSku || (!normalizedTitle && !normalizedHandle)) {
    return null;
  }

  const storeDomain = requireSecret('SHOPIFY_STORE_DOMAIN');
  const accessToken = requireSecret('SHOPIFY_ACCESS_TOKEN');
  const matches: ShopifyProductRecord[] = [];
  let sinceId = 0;

  for (let page = 0; page < maxPages; page += 1) {
    const url = new URL(`https://${storeDomain}/admin/api/2024-04/products.json`);
    url.searchParams.set('limit', '250');
    if (sinceId > 0) {
      url.searchParams.set('since_id', String(sinceId));
    }

    const response = await fetch(url, {
      headers: {
        'X-Shopify-Access-Token': accessToken,
        'Content-Type': 'application/json',
      },
    });

    const body = await response.json().catch(() => ({})) as ShopifyProductsResponse;
    if (!response.ok) {
      throw new HttpError(response.status, `Shopify API error: HTTP ${response.status} on /products.json`, {
        service: 'shopify',
        code: 'SHOPIFY_HTTP_ERROR',
        retryable: response.status >= 500,
      });
    }

    const products = Array.isArray(body.products) ? body.products : [];
    if (products.length === 0) {
      break;
    }

    for (const product of products) {
      const title = product.title?.trim().toLowerCase() ?? '';
      const handle = product.handle?.trim().toLowerCase() ?? '';
      const titleMatch = Boolean(normalizedTitle) && title === normalizedTitle;
      const handleMatch = Boolean(normalizedHandle)
        && (handle === normalizedHandle || handle.startsWith(`${normalizedHandle}-`));

      const skuMatch = (product.variants ?? []).some((variant) => variant.sku?.trim().toLowerCase() === normalizedSku);

      if (skuMatch && (titleMatch || handleMatch)) {
        matches.push(product);
      }
    }

    sinceId = Number(products[products.length - 1]?.id ?? sinceId);
  }

  if (matches.length === 0) {
    return null;
  }

  return [...matches].sort((left, right) => right.id - left.id)[0] ?? null;
}

export async function getProduct(id: number): Promise<ShopifyUnifiedProductResult | null> {
  const data = await graphQlRequest<{
    product: {
      id: string;
      title: string;
      handle?: string | null;
      status?: string | null;
      onlineStoreUrl?: string | null;
    } | null;
  }>(
    `query GetProduct($id: ID!) {
      product(id: $id) {
        id
        title
        handle
        status
        onlineStoreUrl
      }
    }`,
    { id: toShopifyProductGid(id) },
  );

  if (!data.product?.id) {
    return null;
  }

  return {
    id: parseShopifyNumericId(data.product.id),
    adminGraphqlApiId: data.product.id,
    title: data.product.title,
    handle: data.product.handle,
    status: data.product.status,
    ...(data.product.onlineStoreUrl !== undefined ? { onlineStoreUrl: data.product.onlineStoreUrl } : {}),
  };
}

export async function getProductShippingInspection(productId: number): Promise<ShopifyShippingInspection | null> {
  type ShippingProduct = {
    id: string;
    variants: { nodes: ShopifyShippingInspection['variants']; pageInfo: { hasNextPage: boolean } };
    width: ShopifyShippingInspection['dimensionMetafields']['width'];
    depth: ShopifyShippingInspection['dimensionMetafields']['depth'];
    height: ShopifyShippingInspection['dimensionMetafields']['height'];
    legacyWidth: ShopifyShippingInspection['dimensionMetafields']['width'];
    legacyDepth: ShopifyShippingInspection['dimensionMetafields']['depth'];
    legacyHeight: ShopifyShippingInspection['dimensionMetafields']['height'];
  };
  let servedApiVersion: string | null = null;
  const data = await graphQlRequest<{
    product: ShippingProduct | null;
    widthDefinition: { nodes: Array<{ id: string; name: string; type: { name: string } }> };
    depthDefinition: { nodes: Array<{ id: string; name: string; type: { name: string } }> };
    heightDefinition: { nodes: Array<{ id: string; name: string; type: { name: string } }> };
    currentAppInstallation: { accessScopes: Array<{ handle: string }> };
    measurementInput: { inputFields: Array<{ name: string }> } | null;
    inventoryItemInput: { inputFields: Array<{ name: string }> } | null;
    variantInput: { inputFields: Array<{ name: string }> } | null;
    inventoryItemType: { fields: Array<{ name: string }> } | null;
    shopType: { fields: Array<{ name: string }> } | null;
    measurementType: { fields: Array<{ name: string }> } | null;
    schema: {
      queryType: { fields: Array<{ name: string }> };
      mutationType: { fields: Array<{ name: string }> } | null;
    };
  }>(
    `query InspectProductShipping($id: ID!) {
      product(id: $id) {
        id
        variants(first: 100) {
          nodes {
            id sku
            inventoryItem {
              id requiresShipping
              measurement { weight { value unit } }
            }
          }
          pageInfo { hasNextPage }
        }
        width: metafield(namespace: "custom", key: "${SHOPIFY_SHIPPING_DIMENSION_KEYS.width}") { value type compareDigest definition { id name } }
        depth: metafield(namespace: "custom", key: "${SHOPIFY_SHIPPING_DIMENSION_KEYS.depth}") { value type compareDigest definition { id name } }
        height: metafield(namespace: "custom", key: "${SHOPIFY_SHIPPING_DIMENSION_KEYS.height}") { value type compareDigest definition { id name } }
        legacyWidth: metafield(namespace: "custom", key: "shipping_width") { value type compareDigest definition { id name } }
        legacyDepth: metafield(namespace: "custom", key: "shipping_depth") { value type compareDigest definition { id name } }
        legacyHeight: metafield(namespace: "custom", key: "shipping_height") { value type compareDigest definition { id name } }
      }
      widthDefinition: metafieldDefinitions(first: 1, ownerType: PRODUCT, namespace: "custom", key: "${SHOPIFY_SHIPPING_DIMENSION_KEYS.width}") { nodes { id name type { name } } }
      depthDefinition: metafieldDefinitions(first: 1, ownerType: PRODUCT, namespace: "custom", key: "${SHOPIFY_SHIPPING_DIMENSION_KEYS.depth}") { nodes { id name type { name } } }
      heightDefinition: metafieldDefinitions(first: 1, ownerType: PRODUCT, namespace: "custom", key: "${SHOPIFY_SHIPPING_DIMENSION_KEYS.height}") { nodes { id name type { name } } }
      currentAppInstallation { accessScopes { handle } }
      measurementInput: __type(name: "InventoryItemMeasurementInput") { inputFields { name } }
      inventoryItemInput: __type(name: "InventoryItemInput") { inputFields { name } }
      variantInput: __type(name: "ProductVariantSetInput") { inputFields { name } }
      inventoryItemType: __type(name: "InventoryItem") { fields { name } }
      shopType: __type(name: "Shop") { fields { name } }
      measurementType: __type(name: "InventoryItemMeasurement") { fields { name } }
      schema: __schema {
        queryType { fields { name } }
        mutationType { fields { name } }
      }
    }`,
    { id: toShopifyProductGid(productId) },
    (version) => { servedApiVersion = version; },
  );
  if (!data.product) return null;
  const definition = (entry: { id: string; name: string; type: { name: string } } | undefined) =>
    entry ? { id: entry.id, name: entry.name, type: entry.type.name } : null;
  return {
    productId: data.product.id,
    servedApiVersion,
    accessScopes: data.currentAppInstallation.accessScopes.map(({ handle }) => handle),
    packageAssignmentSupported: data.measurementInput?.inputFields.some(({ name }) => name === 'shippingPackageId') ?? false,
    inventoryPackageFields: data.inventoryItemType?.fields.map(({ name }) => name).filter((name) => /package/i.test(name)) ?? [],
    shopPackageFields: data.shopType?.fields.map(({ name }) => name).filter((name) => /package/i.test(name)) ?? [],
    measurementPackageFields: data.measurementType?.fields.map(({ name }) => name).filter((name) => /package/i.test(name)) ?? [],
    packageQueries: data.schema.queryType.fields.map(({ name }) => name).filter((name) => /package/i.test(name)),
    packageMutations: data.schema.mutationType?.fields.map(({ name }) => name).filter((name) => /package/i.test(name)) ?? [],
    packedSizeSchema: {
      measurementInputFields: data.measurementInput?.inputFields.map(({ name }) => name) ?? [],
      inventoryItemInputFields: data.inventoryItemInput?.inputFields.map(({ name }) => name) ?? [],
      variantInputFields: data.variantInput?.inputFields.map(({ name }) => name) ?? [],
      measurementOutputFields: data.measurementType?.fields.map(({ name }) => name) ?? [],
      inventoryItemOutputFields: data.inventoryItemType?.fields.map(({ name }) => name) ?? [],
    },
    variants: data.product.variants.nodes,
    variantsTruncated: data.product.variants.pageInfo.hasNextPage,
    dimensionMetafields: { width: data.product.width, depth: data.product.depth, height: data.product.height },
    legacyDimensionMetafields: { width: data.product.legacyWidth, depth: data.product.legacyDepth, height: data.product.legacyHeight },
    dimensionDefinitions: {
      width: definition(data.widthDefinition.nodes[0]),
      depth: definition(data.depthDefinition.nodes[0]),
      height: definition(data.heightDefinition.nodes[0]),
    },
  };
}

function requireShippingUpdate(value: unknown): ShopifyShippingUpdate {
  const fail = () => new HttpError(400, 'Shipping update requires variantId, positive widthInches/depthInches/heightInches and optional non-negative weightPounds only.', {
    service: 'shopify', code: 'INVALID_SHOPIFY_SHIPPING_UPDATE', retryable: false,
  });
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw fail();
  const fields = value as Record<string, unknown>;
  const allowed = ['variantId', 'weightPounds', 'widthInches', 'depthInches', 'heightInches'];
  if (Object.keys(fields).some((key) => !allowed.includes(key))) throw fail();
  const { variantId, weightPounds, widthInches, depthInches, heightInches } = fields;
  const positive = (entry: unknown): entry is number => typeof entry === 'number' && Number.isFinite(entry) && entry > 0;
  if (typeof variantId !== 'number' || !Number.isSafeInteger(variantId) || variantId <= 0
    || (weightPounds !== undefined && (typeof weightPounds !== 'number' || !Number.isFinite(weightPounds) || weightPounds < 0))
    || !positive(widthInches) || !positive(depthInches) || !positive(heightInches)) throw fail();
  return { variantId, ...(weightPounds === undefined ? {} : { weightPounds }), widthInches, depthInches, heightInches };
}

export async function updateProductShipping(productId: number, value: unknown): Promise<ShopifyShippingInspection> {
  if (!Number.isSafeInteger(productId) || productId <= 0) {
    throw new HttpError(400, 'productId must be a positive safe integer.', {
      service: 'shopify', code: 'INVALID_PRODUCT_ID', retryable: false,
    });
  }
  const shipping = requireShippingUpdate(value);
  const before = await getProductShippingInspection(productId);
  const variantId = `gid://shopify/ProductVariant/${shipping.variantId}`;
  const variant = before?.variants.find((entry) => entry.id === variantId);
  if (!before || before.productId !== toShopifyProductGid(productId) || before.variantsTruncated || !variant) {
    throw new HttpError(409, 'Shipping update requires a complete product read and a variant belonging to that product. No changes made.', {
      service: 'shopify', code: 'SHOPIFY_SHIPPING_TARGET_MISMATCH', retryable: false,
    });
  }
  const dimensions = [
    { axis: 'width', value: shipping.widthInches },
    { axis: 'depth', value: shipping.depthInches },
    { axis: 'height', value: shipping.heightInches },
  ] as const;
  const metafields = dimensions.map(({ axis, value: dimension }) => {
    const definition = before.dimensionDefinitions?.[axis];
    if (!definition || definition.type !== 'number_decimal') {
      throw new HttpError(409, `custom.${SHOPIFY_SHIPPING_DIMENSION_KEYS[axis]} requires an existing Decimal number product definition. No changes made.`, {
        service: 'shopify', code: 'SHOPIFY_SHIPPING_DEFINITION_MISMATCH', retryable: false,
      });
    }
    const existing = before.dimensionMetafields[axis];
    if (existing && (existing.type !== 'number_decimal' || !existing.compareDigest)) {
      throw new HttpError(409, 'Shipping metafields require matching decimal types and concurrency digests. No changes made.', {
        service: 'shopify', code: 'SHOPIFY_SHIPPING_METAFIELD_CONFLICT', retryable: false,
      });
    }
    return {
      ownerId: before.productId, namespace: 'custom', key: SHOPIFY_SHIPPING_DIMENSION_KEYS[axis],
      type: 'number_decimal', value: String(dimension), compareDigest: existing?.compareDigest ?? null,
    };
  });
  if (shipping.weightPounds !== undefined) {
    const weightResult = await graphQlRequest<{
      inventoryItemUpdate: {
        inventoryItem: { id: string; measurement: { weight: { value: number; unit: string } | null } } | null;
        userErrors: Array<{ message: string }>;
      };
    }>(
      `mutation UpdateProductShippingWeight($id: ID!, $input: InventoryItemInput!) {
        inventoryItemUpdate(id: $id, input: $input) {
          inventoryItem { id measurement { weight { value unit } } }
          userErrors { message }
        }
      }`,
      { id: variant.inventoryItem.id, input: { measurement: { weight: { value: shipping.weightPounds, unit: 'POUNDS' } } } },
    ).catch((error: unknown) => {
      throw new HttpError(502, `Native weight request was unconfirmed and may have changed the weight; custom dimensions were not written. Re-read shipping before retrying. ${error instanceof Error ? error.message : String(error)}`, {
        service: 'shopify', code: 'SHOPIFY_SHIPPING_WEIGHT_UNCONFIRMED', retryable: false,
      });
    });
    const weightErrors = weightResult.inventoryItemUpdate.userErrors;
    const updatedItem = weightResult.inventoryItemUpdate.inventoryItem;
    if (weightErrors.length || updatedItem?.id !== variant.inventoryItem.id
      || updatedItem.measurement.weight?.value !== shipping.weightPounds || updatedItem.measurement.weight.unit !== 'POUNDS') {
      throw new HttpError(502, `Native weight update failed or was unconfirmed; custom dimensions were not written. ${weightErrors.map(({ message }) => message).join('; ')}`, {
        service: 'shopify', code: 'SHOPIFY_SHIPPING_WEIGHT_UNCONFIRMED', retryable: false,
      });
    }
  }
  try {
    const dimensionResult = await graphQlRequest<{
      metafieldsSet: { metafields: Array<{ key: string; value: string }> | null; userErrors: Array<{ message: string }> };
    }>(
      `mutation UpdateProductShippingDimensions($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          metafields { key value }
          userErrors { message }
        }
      }`,
      { metafields },
    );
    const errors = dimensionResult.metafieldsSet.userErrors;
    if (errors.length) {
      throw new HttpError(502, errors.map(({ message }) => message).join('; '), {
        service: 'shopify', code: 'SHOPIFY_SHIPPING_DIMENSIONS_FAILED', retryable: false,
      });
    }
  } catch (error) {
    const weightStatus = shipping.weightPounds === undefined ? 'Native weight was left unchanged' : 'Native weight was updated';
    throw new HttpError(502, `${weightStatus}, but custom dimensions were not confirmed. Re-read shipping before retrying. ${error instanceof Error ? error.message : String(error)}`, {
      service: 'shopify', code: 'SHOPIFY_SHIPPING_PARTIAL_UPDATE', retryable: false,
    });
  }
  const after = await getProductShippingInspection(productId).catch((error: unknown) => {
    throw new HttpError(502, `Shipping writes were attempted but readback failed. Re-read shipping before retrying. ${error instanceof Error ? error.message : String(error)}`, {
      service: 'shopify', code: 'SHOPIFY_SHIPPING_READBACK_FAILED', retryable: false,
    });
  });
  const afterVariant = after?.variants.find((entry) => entry.id === variantId);
  const weight = afterVariant?.inventoryItem.measurement.weight;
  const expectedWeight = shipping.weightPounds === undefined
    ? variant.inventoryItem.measurement.weight
    : { value: shipping.weightPounds, unit: 'POUNDS' };
  const weightMatches = expectedWeight ? weight?.value === expectedWeight.value && weight.unit === expectedWeight.unit : weight === null;
  if (!after || after.productId !== before.productId || after.variantsTruncated
    || afterVariant?.inventoryItem.id !== variant.inventoryItem.id || !weightMatches
    || dimensions.some(({ axis, value: expected }) => {
      const field = after.dimensionMetafields[axis];
      return !field || field.type !== 'number_decimal' || Number(field.value) !== expected
        || field.definition?.id !== before.dimensionDefinitions?.[axis]?.id;
    })) {
    throw new HttpError(502, 'Shipping writes were attempted but exact values could not be verified. Re-read shipping before retrying.', {
      service: 'shopify', code: 'SHOPIFY_SHIPPING_READBACK_FAILED', retryable: false,
    });
  }
  return after;
}

export async function publishProductToOnlineStore(productId: number): Promise<ShopifyUnifiedProductResult> {
  if (!Number.isSafeInteger(productId) || productId <= 0) {
    throw new HttpError(400, 'productId must be a positive integer.', {
      service: 'shopify', code: 'INVALID_PRODUCT_ID', retryable: false,
    });
  }
  const product = await getProduct(productId);
  if (!product) {
    throw new HttpError(404, 'Shopify product was not found.', {
      service: 'shopify', code: 'SHOPIFY_PRODUCT_NOT_FOUND', retryable: false,
    });
  }
  if (product.status !== 'ACTIVE') {
    throw new HttpError(409, 'Shopify product must be active before Online Store publication.', {
      service: 'shopify', code: 'SHOPIFY_PRODUCT_NOT_ACTIVE', retryable: false,
    });
  }
  if (product.onlineStoreUrl) return product;

  const storeDomain = requireSecret('SHOPIFY_STORE_DOMAIN');
  const response = await fetch(`https://${storeDomain}/admin/api/2024-04/products/${productId}.json`, {
    method: 'PUT',
    headers: {
      'X-Shopify-Access-Token': requireSecret('SHOPIFY_ACCESS_TOKEN'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ product: { id: productId, published_at: new Date().toISOString(), published_scope: 'web' } }),
    signal: AbortSignal.timeout(12_000),
  });
  const body = await response.json() as { product?: { id: number; published_at?: string | null } };
  if (!response.ok) {
    throw new HttpError(response.status, `Shopify Online Store publication failed (HTTP ${response.status}).`, {
      service: 'shopify', code: 'SHOPIFY_ONLINE_STORE_PUBLICATION_FAILED', retryable: response.status >= 500,
    });
  }
  if (body.product?.id !== productId || !body.product.published_at || Number.isNaN(Date.parse(body.product.published_at))) {
    throw new HttpError(502, 'Shopify did not confirm Online Store publication.', {
      service: 'shopify', code: 'SHOPIFY_ONLINE_STORE_PUBLICATION_UNCONFIRMED', retryable: false,
    });
  }
  const publishedProduct = await getProduct(productId);
  if (!publishedProduct?.onlineStoreUrl || publishedProduct.status !== 'ACTIVE') {
    throw new HttpError(502, 'Shopify saved publication, but the Online Store URL is not available yet.', {
      service: 'shopify', code: 'SHOPIFY_ONLINE_STORE_URL_UNAVAILABLE', retryable: true,
    });
  }
  return publishedProduct;
}

export interface ShopifyProductSaleState {
  id: number;
  status: string | null;
  tags: string[];
  totalInventory: number | null;
  variantsTruncated: boolean;
  variants: Array<{
    id: string;
    sku: string | null;
    position: number | null;
    inventoryPolicy: string;
    inventoryQuantity: number | null;
    tracked: boolean | null;
  }>;
}

function requirePositiveProductId(productId: number): void {
  if (!Number.isSafeInteger(productId) || productId <= 0) {
    throw new HttpError(400, 'productId must be a positive integer.', {
      service: 'shopify', code: 'INVALID_PRODUCT_ID', retryable: false,
    });
  }
}

function throwOnUserErrors(userErrors: Array<{ message: string }> | undefined, code: string, fallback: string): void {
  const errors = userErrors ?? [];
  if (errors.length === 0) return;
  throw new HttpError(502, errors.map(({ message }) => message?.trim()).filter(Boolean).join('; ') || fallback, {
    service: 'shopify', code, retryable: false,
  });
}

export async function getProductSaleState(productId: number): Promise<ShopifyProductSaleState | null> {
  requirePositiveProductId(productId);
  const data = await graphQlRequest<{
    product: {
      id: string;
      status: string | null;
      tags: string[];
      totalInventory: number | null;
      variants: {
        nodes: Array<{
          id: string;
          sku: string | null;
          position: number | null;
          inventoryPolicy: string;
          inventoryQuantity: number | null;
          inventoryItem: { tracked: boolean | null } | null;
        }>;
        pageInfo: { hasNextPage: boolean };
      };
    } | null;
  }>(
    `query GetProductSaleState($id: ID!) {
      product(id: $id) {
        id status tags totalInventory
        variants(first: 100) {
          nodes { id sku position inventoryPolicy inventoryQuantity inventoryItem { tracked } }
          pageInfo { hasNextPage }
        }
      }
    }`,
    { id: toShopifyProductGid(productId) },
  );
  if (!data.product) return null;

  return {
    id: parseShopifyNumericId(data.product.id),
    status: data.product.status,
    tags: data.product.tags ?? [],
    totalInventory: data.product.totalInventory,
    variantsTruncated: data.product.variants.pageInfo.hasNextPage,
    variants: data.product.variants.nodes.map((node) => ({
      id: node.id,
      sku: node.sku,
      position: node.position,
      inventoryPolicy: node.inventoryPolicy,
      inventoryQuantity: node.inventoryQuantity,
      tracked: node.inventoryItem?.tracked ?? null,
    })),
  };
}

// tagsAdd appends tags; unlike productSet's tag list it never replaces or removes the product's existing tags.
export async function addProductTags(productId: number, tags: string[]): Promise<void> {
  requirePositiveProductId(productId);
  const cleaned = Array.from(new Set(tags.map((tag) => tag.trim()).filter(Boolean)));
  if (cleaned.length === 0) return;

  const data = await graphQlRequest<{ tagsAdd: { userErrors: Array<{ message: string }> } }>(
    `mutation AddProductTags($id: ID!, $tags: [String!]!) {
      tagsAdd(id: $id, tags: $tags) {
        node { id }
        userErrors { field message }
      }
    }`,
    { id: toShopifyProductGid(productId), tags: cleaned },
  );
  throwOnUserErrors(data.tagsAdd.userErrors, 'SHOPIFY_TAGS_ADD_FAILED', 'Shopify rejected the tag update.');
}

export async function denyVariantOversell(productId: number, variantIds: string[]): Promise<void> {
  requirePositiveProductId(productId);
  if (variantIds.length === 0) return;

  const data = await graphQlRequest<{ productVariantsBulkUpdate: { userErrors: Array<{ message: string }> } }>(
    `mutation DenyVariantOversell($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
      productVariantsBulkUpdate(productId: $productId, variants: $variants) {
        productVariants { id inventoryPolicy }
        userErrors { field message }
      }
    }`,
    { productId: toShopifyProductGid(productId), variants: variantIds.map((id) => ({ id, inventoryPolicy: 'DENY' })) },
  );
  throwOnUserErrors(data.productVariantsBulkUpdate.userErrors, 'SHOPIFY_VARIANT_POLICY_FAILED', 'Shopify rejected the inventory policy update.');
}

// productSet replaces a product's whole tag list and publish re-applies the record's quantity, so updating a sold
// product could silently remove `sold-archive` and restock it. Relisting must be a deliberate step: remove the tag first.
async function assertProductNotSoldArchived(request: ShopifyUnifiedProductSetRequest): Promise<void> {
  const identifier = request.identifier?.id;
  if (!identifier) return;

  const productId = parseShopifyNumericId(identifier);
  const state = await getProductSaleState(productId);
  if (state && hasSoldArchiveTag(state.tags)) {
    throw new HttpError(409, `Shopify product #${productId} is tagged ${SHOPIFY_SOLD_ARCHIVE_TAG}. Updating it could restock or untag a sold item. Remove the tag in Shopify first if you intend to relist it. No changes made.`, {
      service: 'shopify',
      code: 'SHOPIFY_PRODUCT_SOLD_ARCHIVED',
      retryable: false,
    });
  }
}

export async function upsertProductWithUnifiedRequest(
  request: ShopifyUnifiedProductSetRequest,
): Promise<ShopifyUnifiedProductResult> {
  const ensuredRequest = ensureValidUnitCostsInRequest(ensureConditionMetafieldInRequest(request));
  await assertProductNotSoldArchived(ensuredRequest);
  const data = await graphQlRequest<{
    productSet: {
      product: {
        id: string;
        title: string;
        status?: string | null;
      } | null;
      userErrors: Array<{ message: string }>;
    };
  }>(
    `mutation ProductSet($input: ProductSetInput!, $identifier: ProductSetIdentifiers, $synchronous: Boolean) {
      productSet(input: $input, identifier: $identifier, synchronous: $synchronous) {
        product {
          id
          title
          status
        }
        userErrors {
          field
          message
        }
      }
    }`,
    ensuredRequest as unknown as Record<string, unknown>,
  );

  const userErrors = data.productSet.userErrors ?? [];
  if (userErrors.length > 0) {
    const message = userErrors
      .map((error) => error.message?.trim())
      .filter(Boolean)
      .join('; ');
    throw new Error(message || 'Shopify rejected the unified product mutation.');
  }

  const product = data.productSet.product;
  if (!product?.id) {
    throw new Error('Shopify product mutation returned no product ID.');
  }

  const costWarnings = await verifyVariantUnitCosts(product.id, ensuredRequest);
  return {
    id: parseShopifyNumericId(product.id),
    adminGraphqlApiId: product.id,
    title: product.title,
    status: product.status,
    ...(costWarnings.length > 0 ? { warnings: costWarnings } : {}),
  };
}

export async function upsertExistingProductWithCollectionsInSingleMutation(
  request: ShopifyUnifiedProductSetRequest,
  collectionIds: string[],
): Promise<ShopifyUnifiedUpsertWithCollectionsResult> {
  const ensuredRequest = ensureValidUnitCostsInRequest(ensureConditionMetafieldInRequest(request));
  if (!request.identifier?.id) {
    throw new Error('Single-mutation collection update requires an existing Shopify product ID identifier.');
  }

  const normalizedCollectionIds = Array.from(
    new Set(
      collectionIds
        .map((collectionId) => collectionId.trim())
        .filter((collectionId) => /^gid:\/\/shopify\/Collection\/\d+$/i.test(collectionId)),
    ),
  );

  if (normalizedCollectionIds.length === 0) {
    const product = await upsertProductWithUnifiedRequest(request);
    return {
      product,
      collectionFailures: [],
    };
  }

  await assertProductNotSoldArchived(ensuredRequest);
  const variableDefs: string[] = [
    '$input: ProductSetInput!',
    '$identifier: ProductSetIdentifiers!',
    '$synchronous: Boolean',
    '$productIds: [ID!]!',
  ];

  const mutationFields: string[] = [
    `productSet(input: $input, identifier: $identifier, synchronous: $synchronous) {
      product {
        id
        title
        status
      }
      userErrors {
        field
        message
      }
    }`,
  ];

  const variables: Record<string, unknown> = {
    input: ensuredRequest.input,
    identifier: ensuredRequest.identifier,
    synchronous: ensuredRequest.synchronous,
    productIds: [request.identifier.id],
  };

  normalizedCollectionIds.forEach((collectionId, index) => {
    const variableName = `collectionId${index}`;
    variableDefs.push(`$${variableName}: ID!`);
    mutationFields.push(
      `collectionJoin${index}: collectionAddProducts(id: $${variableName}, productIds: $productIds) {
        userErrors {
          field
          message
        }
      }`,
    );
    variables[variableName] = collectionId;
  });

  const mutation = `mutation UpsertProductAndJoinCollections(${variableDefs.join(', ')}) {
    ${mutationFields.join('\n')}
  }`;

  const data = await graphQlRequest<{
    productSet: {
      product: {
        id: string;
        title: string;
        status?: string | null;
      } | null;
      userErrors: Array<{ message: string }>;
    };
    [key: string]: unknown;
  }>(mutation, variables);

  const userErrors = data.productSet.userErrors ?? [];
  if (userErrors.length > 0) {
    const message = userErrors
      .map((error) => error.message?.trim())
      .filter(Boolean)
      .join('; ');
    throw new Error(message || 'Shopify rejected the unified product mutation.');
  }

  const product = data.productSet.product;
  if (!product?.id) {
    throw new Error('Shopify product mutation returned no product ID.');
  }

  const collectionFailures: string[] = [];
  normalizedCollectionIds.forEach((collectionId, index) => {
    const key = `collectionJoin${index}`;
    const mutationResult = data[key] as { userErrors?: Array<{ message: string }> } | undefined;
    const joinErrors = mutationResult?.userErrors ?? [];
    if (joinErrors.length === 0) return;

    const message = joinErrors
      .map((error) => error.message?.trim())
      .filter(Boolean)
      .join('; ');

    collectionFailures.push(`${collectionId}: ${message || 'Shopify rejected this collection assignment.'}`);
  });

  const costWarnings = await verifyVariantUnitCosts(product.id, ensuredRequest);
  return {
    product: {
      id: parseShopifyNumericId(product.id),
      adminGraphqlApiId: product.id,
      title: product.title,
      status: product.status,
      ...(costWarnings.length > 0 ? { warnings: costWarnings } : {}),
    },
    collectionFailures,
  };
}

const PRODUCT_TAGS_CACHE_TTL_MS = 10 * 60 * 1000;
let productTagsCache: { loadedAt: number; tags: string[] } | null = null;

// Every tag already used on the store's products, so suggestions can reuse the store's own spelling.
export async function getProductTags(maxTags = 1000): Promise<string[]> {
  if (productTagsCache && Date.now() - productTagsCache.loadedAt < PRODUCT_TAGS_CACHE_TTL_MS) {
    return productTagsCache.tags;
  }

  const tags: string[] = [];
  let after: string | null = null;
  while (tags.length < maxTags) {
    const data: {
      productTags: { edges: Array<{ node: string }>; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
    } = await graphQlRequest(
      `query GetProductTags($first: Int!, $after: String) {
        productTags(first: $first, after: $after) {
          edges { node }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { first: 250, after },
    );
    tags.push(...data.productTags.edges.map((edge) => edge.node));
    if (!data.productTags.pageInfo.hasNextPage) break;
    after = data.productTags.pageInfo.endCursor;
  }

  productTagsCache = { loadedAt: Date.now(), tags };
  return tags;
}

export async function getCollections(first = 250): Promise<ShopifyCollectionMatch[]> {
  const data = await graphQlRequest<{
    collections: {
      edges: Array<{ node: ShopifyCollectionMatch & { ruleSet?: { appliedDisjunctively: boolean; rules: ShopifyCollectionRule[] } | null } }>;
    };
  }>(
    `query GetCollections($first: Int!) {
      collections(first: $first, sortKey: TITLE) {
        edges {
          node {
            id
            title
            handle
            ruleSet { appliedDisjunctively rules { column relation condition } }
          }
        }
      }
    }`,
    { first },
  );

  return data.collections.edges.map(({ node }) => ({
    id: node.id,
    title: node.title,
    handle: node.handle,
    isSmartCollection: Boolean(node.ruleSet),
    ...(node.ruleSet ? { appliedDisjunctively: node.ruleSet.appliedDisjunctively, rules: node.ruleSet.rules } : {}),
  }));
}

export async function searchCollections(search: string, first = 250): Promise<ShopifyCollectionMatch[]> {
  const normalizedSearch = search.trim();
  if (!normalizedSearch) {
    return getCollections(first);
  }

  const data = await graphQlRequest<{
    collections: {
      edges: Array<{ node: ShopifyCollectionMatch & { ruleSet?: { appliedDisjunctively: boolean; rules: ShopifyCollectionRule[] } | null } }>;
    };
  }>(
    `query SearchCollections($query: String!, $first: Int!) {
      collections(first: $first, query: $query, sortKey: TITLE) {
        edges {
          node {
            id
            title
            handle
            ruleSet { appliedDisjunctively rules { column relation condition } }
          }
        }
      }
    }`,
    {
      query: normalizedSearch,
      first,
    },
  );

  return data.collections.edges.map(({ node }) => ({
    id: node.id,
    title: node.title,
    handle: node.handle,
    isSmartCollection: Boolean(node.ruleSet),
    ...(node.ruleSet ? { appliedDisjunctively: node.ruleSet.appliedDisjunctively, rules: node.ruleSet.rules } : {}),
  }));
}

export async function searchTaxonomyCategories(search: string, first = 10): Promise<ShopifyTaxonomyCategoryMatch[]> {
  const normalizedSearch = search.trim();
  if (!normalizedSearch) {
    return [];
  }

  const data = await graphQlRequest<{
    taxonomy: {
      categories: {
        edges: Array<{ node: ShopifyTaxonomyCategoryMatch }>;
      };
    };
  }>(
    `query SearchTaxonomyCategories($search: String!, $first: Int!) {
      taxonomy {
        categories(first: $first, search: $search) {
          edges {
            node {
              id
              fullName
              name
              isLeaf
            }
          }
        }
      }
    }`,
    { search: normalizedSearch, first },
  );

  return data.taxonomy.categories.edges.map((edge) => edge.node);
}

export async function getTaxonomyCategoryAttributes(categoryId: string, categorySearch: string): Promise<ShopifyTaxonomyCategoryAttribute[]> {
  const normalizedCategoryId = categoryId.trim();
  const normalizedCategorySearch = categorySearch.trim();
  if (!normalizedCategoryId || !normalizedCategorySearch) return [];

  const data = await graphQlRequest<{
    taxonomy: {
      categories: {
        nodes: Array<{
          id: string;
          attributes: {
            nodes: Array<{
              __typename: 'TaxonomyAttribute' | 'TaxonomyChoiceListAttribute' | 'TaxonomyMeasurementAttribute';
              id: string;
              name?: string;
              values?: { nodes: Array<{ id: string; name: string }> };
              options?: Array<{ key: string; value: string }>;
            }>;
          };
        }>;
      };
    };
  }>(
    `query GetTaxonomyCategoryAttributes($categorySearch: String!) {
      taxonomy {
        categories(first: 25, search: $categorySearch) {
          nodes {
            id
            attributes(first: 250) {
              nodes {
                __typename
                ... on TaxonomyAttribute { id }
                ... on TaxonomyChoiceListAttribute {
                  id
                  name
                  values(first: 250) { nodes { id name } }
                }
                ... on TaxonomyMeasurementAttribute {
                  id
                  name
                  options { key value }
                }
              }
            }
          }
        }
      }
    }`,
    { categorySearch: normalizedCategorySearch },
  );

  const category = data.taxonomy.categories.nodes.find((node) => node.id === normalizedCategoryId);
  const attributes = category?.attributes.nodes ?? [];
  return attributes.map((attribute) => {
    const name = attribute.name?.trim() || attribute.id;
    if (attribute.__typename === 'TaxonomyChoiceListAttribute') {
      return {
        id: attribute.id,
        name,
        type: 'choice' as const,
        values: (attribute.values?.nodes ?? []).map(({ id, name: valueName }) => ({ id, name: valueName })),
      };
    }
    if (attribute.__typename === 'TaxonomyMeasurementAttribute') {
      return {
        id: attribute.id,
        name,
        type: 'measurement' as const,
        options: attribute.options ?? [],
      };
    }
    return { id: attribute.id, name, type: 'text' as const };
  });
}

export async function getColorPatternMetaobjectIdsByTaxonomyValueIds(
  taxonomyValueIds: string[],
): Promise<Record<string, string>> {
  const requestedIds = new Set(taxonomyValueIds.map((id) => id.trim()).filter(Boolean));
  if (requestedIds.size === 0) return {};

  const data = await graphQlRequest<{
    metaobjects: {
      nodes: Array<{
        id: string;
        fields: Array<{ key: string; value?: string | null }>;
      }>;
    };
  }>(
    `query GetColorPatternMetaobjects {
      metaobjects(first: 250, type: "shopify--color-pattern") {
        nodes {
          id
          fields {
            key
            value
          }
        }
      }
    }`,
    {},
  );

  const resolved: Record<string, string> = {};
  for (const metaobject of data.metaobjects.nodes) {
    const rawReferences = metaobject.fields.find((field) => field.key === 'color_taxonomy_reference')?.value;
    if (!rawReferences) continue;
    try {
      const references: unknown = JSON.parse(rawReferences);
      if (!Array.isArray(references)) continue;
      for (const reference of references) {
        if (typeof reference === 'string' && requestedIds.has(reference)) {
          resolved[reference] = metaobject.id;
        }
      }
    } catch {
      // Ignore malformed metadata from individual metaobjects.
    }
  }

  return resolved;
}

function buildTaxonomySearchCandidates(raw: string): string[] {
  const normalized = raw.trim();
  if (!normalized) return [];

  const candidates: string[] = [normalized];
  const segments = normalized
    .split('>')
    .map((segment) => segment.trim())
    .filter(Boolean);

  if (segments.length > 0) {
    const leaf = segments[segments.length - 1];
    if (segments.length > 1) {
      const leafPair = `${segments[segments.length - 2]} ${leaf}`.trim();
      candidates.push(leafPair);
    }
    candidates.push(leaf);
  }

  candidates.push(normalized.replace(/\s*>\s*/g, ' '));

  return Array.from(new Set(candidates.map((candidate) => candidate.trim()).filter(Boolean)));
}

function getTaxonomyCandidateSpecificity(lookupCandidate: string): number {
  const normalized = lookupCandidate.trim().toLowerCase();
  if (!normalized) return 0;
  if (normalized.includes('>')) return 4;
  const tokenCount = normalized.split(/\s+/).filter(Boolean).length;
  if (tokenCount >= 2) return 3;
  return 1;
}

function scoreTaxonomyMatch(match: ShopifyTaxonomyCategoryMatch, lookup: string): number {
  const normalizedLookup = lookup.trim().toLowerCase();
  const normalizedName = match.name.trim().toLowerCase();
  const normalizedFullName = match.fullName.trim().toLowerCase();
  const lookupSegments = lookup
    .split('>')
    .map((segment) => segment.trim().toLowerCase())
    .filter(Boolean);
  const leafLookup = lookupSegments[lookupSegments.length - 1] ?? normalizedLookup;
  const prefixTwo = lookupSegments.slice(0, 2).join(' > ');
  const prefixOne = lookupSegments.slice(0, 1).join(' > ');

  let score = 0;

  if (normalizedFullName === normalizedLookup) score += 100;
  if (normalizedName === normalizedLookup) score += 80;
  if (normalizedName === leafLookup) score += 50;
  if (normalizedFullName.includes(leafLookup)) score += 20;

  if (lookupSegments.length > 0) {
    const matchedSegments = lookupSegments.filter((segment) => normalizedFullName.includes(segment)).length;
    score += matchedSegments * 8;
    if (matchedSegments === lookupSegments.length) score += 20;
  }

  if (prefixTwo && normalizedFullName.startsWith(prefixTwo)) {
    score += 35;
  } else if (prefixOne && normalizedFullName.startsWith(prefixOne)) {
    score += 15;
  }

  if (match.isLeaf) score += 5;

  return score;
}

export async function resolveTaxonomyCategory(searchOrId: string): Promise<ShopifyTaxonomyCategoryMatch | null> {
  const normalized = searchOrId.trim();
  if (!normalized) return null;

  if (normalized.startsWith('gid://shopify/TaxonomyCategory/')) {
    return {
      id: normalized,
      fullName: normalized,
      name: normalized.split('/').pop() ?? normalized,
      isLeaf: true,
    };
  }

  const candidates = buildTaxonomySearchCandidates(normalized);
  const matchesById = new Map<string, ShopifyTaxonomyCategoryMatch>();
  const matchSpecificityById = new Map<string, number>();

  for (const candidate of candidates) {
    const candidateSpecificity = getTaxonomyCandidateSpecificity(candidate);
    const candidateMatches = await searchTaxonomyCategories(candidate, 25);
    candidateMatches.forEach((match) => {
      if (!matchesById.has(match.id)) {
        matchesById.set(match.id, match);
      }
      const previousSpecificity = matchSpecificityById.get(match.id) ?? 0;
      if (candidateSpecificity > previousSpecificity) {
        matchSpecificityById.set(match.id, candidateSpecificity);
      }
    });
  }

  const matches = Array.from(matchesById.values());
  if (matches.length === 0) return null;

  const normalizedLower = normalized.toLowerCase();
  const exactFullName = matches.find((match) => match.fullName.toLowerCase() === normalizedLower);
  if (exactFullName) return exactFullName;

  const exactLeafNameMatches = matches.filter((match) => match.name.toLowerCase() === normalizedLower);
  if (exactLeafNameMatches.length === 1) return exactLeafNameMatches[0];

  if (matches.length === 1) return matches[0];

  const scored = matches
    .map((match) => ({
      match,
      score: scoreTaxonomyMatch(match, normalized) + ((matchSpecificityById.get(match.id) ?? 0) * 10),
    }))
    .sort((left, right) => right.score - left.score);

  const best = scored[0];
  const runnerUp = scored[1];
  if (best && best.score >= 25 && (!runnerUp || best.score >= runnerUp.score)) {
    return best.match;
  }

  return null;
}

export async function addProductToCollections(productId: number, collectionIds: string[]): Promise<void> {
  if (!Number.isFinite(productId) || productId <= 0 || collectionIds.length === 0) return;

  const productGid = `gid://shopify/Product/${productId}`;
  const normalizedCollectionIds = Array.from(
    new Set(
      collectionIds
        .map((collectionId) => collectionId.trim())
        .filter((collectionId) => /^gid:\/\/shopify\/Collection\/\d+$/i.test(collectionId)),
    ),
  );

  const assignmentFailures: string[] = [];

  for (const collectionId of normalizedCollectionIds) {
    const data = await graphQlRequest<{
      collectionAddProducts: {
        userErrors: Array<{ message: string }>;
      };
    }>(
      `mutation AddProductToCollection($id: ID!, $productIds: [ID!]!) {
        collectionAddProducts(id: $id, productIds: $productIds) {
          userErrors {
            field
            message
          }
        }
      }`,
      {
        id: collectionId,
        productIds: [productGid],
      },
    );

    const userErrors = data.collectionAddProducts.userErrors ?? [];
    if (userErrors.length > 0) {
      const message = userErrors
        .map((error) => error.message?.trim())
        .filter(Boolean)
        .join('; ');
      assignmentFailures.push(`${collectionId}: ${message || 'Shopify rejected this collection assignment.'}`);
    }
  }

  if (assignmentFailures.length > 0) {
    throw new Error(`Collection assignment failed for ${assignmentFailures.length} collection(s): ${assignmentFailures.join(' | ')}`);
  }
}

export async function updateProductCategory(productId: number, categoryId: string): Promise<void> {
  const normalizedCategoryId = categoryId.trim();
  if (!normalizedCategoryId) return;

  const data = await graphQlRequest<{
    productUpdate: {
      userErrors: Array<{ message: string }>;
    };
  }>(
    `mutation UpdateProductCategory($product: ProductUpdateInput!) {
      productUpdate(product: $product) {
        userErrors {
          field
          message
        }
      }
    }`,
    {
      product: {
        id: `gid://shopify/Product/${productId}`,
        category: normalizedCategoryId,
      },
    },
  );

  const userErrors = data.productUpdate.userErrors ?? [];
  if (userErrors.length > 0) {
    const message = userErrors
      .map((error) => error.message?.trim())
      .filter(Boolean)
      .join('; ');
    throw new Error(message || 'Shopify rejected the product category update.');
  }
}

export async function syncProductVariantInventoryLevels(
  productId: number,
  variants: Array<{ sku?: string; position?: number; quantity: number }>,
): Promise<void> {
  if (!Number.isFinite(productId) || productId <= 0) return;

  const debugEnabled = (() => {
    const normalized = String(process.env.SHOPIFY_APPROVAL_PUBLISH_DEBUG ?? '').trim().toLowerCase();
    return normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on';
  })();

  const targetVariants = variants
    .map((variant, index) => ({
      sku: variant.sku?.trim() || undefined,
      position: Number.isFinite(variant.position) ? Number(variant.position) : index + 1,
      quantity: Math.max(0, Math.trunc(Number(variant.quantity))),
    }))
    .filter((variant) => Number.isFinite(variant.quantity));

  if (targetVariants.length === 0) return;

  if (debugEnabled) {
    logInfo('Shopify inventory sync target variants resolved', {
      productId,
      targetVariants,
    });
  }

  const storeDomain = requireSecret('SHOPIFY_STORE_DOMAIN');
  const accessToken = requireSecret('SHOPIFY_ACCESS_TOKEN');

  const productResponse = await fetch(`https://${storeDomain}/admin/api/2024-04/products/${productId}.json?fields=id,variants`, {
    headers: {
      'X-Shopify-Access-Token': accessToken,
      'Content-Type': 'application/json',
    },
  });

  const productBody = await productResponse.json().catch(() => ({})) as {
    product?: {
      variants?: Array<{
        id?: number;
        sku?: string;
        position?: number;
        inventory_item_id?: number;
      }>;
    };
  };

  if (!productResponse.ok) {
    throw new Error(`Unable to fetch Shopify product variants for inventory sync (HTTP ${productResponse.status}).`);
  }

  if (debugEnabled) {
    const debugVariants = (productBody.product?.variants ?? []).map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      position: variant.position,
      inventory_item_id: variant.inventory_item_id,
    }));
    logInfo('Shopify inventory sync loaded live product variants', {
      productId,
      liveVariantCount: debugVariants.length,
      liveVariants: debugVariants,
    });
  }

  const configuredLocationIdRaw = getOptionalSecret('SHOPIFY_INVENTORY_LOCATION_ID')
    || getOptionalSecret('SHOPIFY_LOCATION_ID')
    || getOptionalSecret('VITE_SHOPIFY_INVENTORY_LOCATION_ID')
    || getOptionalSecret('VITE_SHOPIFY_LOCATION_ID');
  const configuredLocationId = configuredLocationIdRaw ? Number(configuredLocationIdRaw) : undefined;
  const hasConfiguredLocationId = Number.isFinite(configuredLocationId) && Number(configuredLocationId) > 0;

  let selectedLocation: { id?: number; active?: boolean } | undefined;
  let locationCount = 0;
  const locationId = hasConfiguredLocationId
    ? Number(configuredLocationId)
    : await (async () => {
      const locationResponse = await fetch(`https://${storeDomain}/admin/api/2024-04/locations.json?limit=1`, {
        headers: {
          'X-Shopify-Access-Token': accessToken,
          'Content-Type': 'application/json',
        },
      });

      const locationBody = await locationResponse.json().catch(() => ({})) as {
        locations?: Array<{ id?: number; active?: boolean }>;
      };

      if (!locationResponse.ok) {
        if (locationResponse.status === 403) {
          throw new Error('Unable to fetch Shopify locations for inventory sync (HTTP 403). Configure SHOPIFY_INVENTORY_LOCATION_ID or grant the app read_locations scope.');
        }
        throw new Error(`Unable to fetch Shopify locations for inventory sync (HTTP ${locationResponse.status}).`);
      }

      locationCount = (locationBody.locations ?? []).length;
      selectedLocation = (locationBody.locations ?? []).find((location) => location.active !== false) ?? locationBody.locations?.[0];
      return selectedLocation?.id;
    })();

  if (!Number.isFinite(locationId) || Number(locationId) <= 0) {
    throw new Error('Unable to determine Shopify location for inventory sync.');
  }

  if (debugEnabled) {
    logInfo('Shopify inventory sync selected location', {
      productId,
      locationId: Number(locationId),
      locationSource: hasConfiguredLocationId ? 'configured' : 'shopify-locations-api',
      configuredLocationIdRaw,
      selectedLocation,
      locationCount,
    });
  }

  const liveVariants = productBody.product?.variants ?? [];
  const updateFailures: string[] = [];

  for (const targetVariant of targetVariants) {
    const matchedVariant = (() => {
      if (targetVariant.sku) {
        const skuMatch = liveVariants.find((variant) => (variant.sku?.trim() || '') === targetVariant.sku);
        if (skuMatch) return skuMatch;
      }

      return liveVariants.find((variant) => {
        const variantPosition = Number.isFinite(variant.position) ? Number(variant.position) : undefined;
        return variantPosition === targetVariant.position;
      });
    })();

    const inventoryItemId = matchedVariant?.inventory_item_id;
    if (!Number.isFinite(inventoryItemId) || Number(inventoryItemId) <= 0) {
      if (debugEnabled) {
        logInfo('Shopify inventory sync variant mapping failed', {
          productId,
          targetVariant,
          reason: 'inventory_item_id_missing',
        });
      }
      updateFailures.push(`Could not map inventory item for variant ${targetVariant.sku ? `SKU ${targetVariant.sku}` : `position ${targetVariant.position}`}.`);
      continue;
    }

    const setResponse = await fetch(`https://${storeDomain}/admin/api/2024-04/inventory_levels/set.json`, {
      method: 'POST',
      headers: {
        'X-Shopify-Access-Token': accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        location_id: Number(locationId),
        inventory_item_id: Number(inventoryItemId),
        available: targetVariant.quantity,
      }),
    });

    if (debugEnabled) {
      const errorBody = setResponse.ok
        ? undefined
        : await setResponse.text().catch(() => '');
      logInfo('Shopify inventory sync set response', {
        productId,
        targetVariant,
        inventoryItemId: Number(inventoryItemId),
        locationId: Number(locationId),
        httpStatus: setResponse.status,
        ok: setResponse.ok,
        errorBody,
      });
    }

    if (!setResponse.ok) {
      if (setResponse.status === 403) {
        updateFailures.push(`Shopify rejected inventory update for ${targetVariant.sku ? `SKU ${targetVariant.sku}` : `position ${targetVariant.position}`} (HTTP 403). Ensure the app token has write_inventory scope and access to location ${Number(locationId)}.`);
      } else {
        updateFailures.push(`Shopify rejected inventory update for ${targetVariant.sku ? `SKU ${targetVariant.sku}` : `position ${targetVariant.position}`} (HTTP ${setResponse.status}).`);
      }
    }
  }

  if (updateFailures.length > 0) {
    throw new Error(`Inventory quantity sync failed for ${updateFailures.length} variant(s): ${updateFailures.join(' | ')}`);
  }
}

export async function uploadImageFile(
  filename: string,
  mimeType: string,
  file: string,
  alt?: string,
): Promise<ShopifyUploadedImageResult> {
  const normalizedFilename = normalizeProductImageFilename(filename);
  const stagedData = await graphQlRequest<{
    stagedUploadsCreate: {
      stagedTargets: ShopifyStagedUploadTarget[];
      userErrors: Array<{ message: string }>;
    };
  }>(
    `mutation CreateStagedImageUpload($input: [StagedUploadInput!]!) {
      stagedUploadsCreate(input: $input) {
        stagedTargets {
          url
          resourceUrl
          parameters {
            name
            value
          }
        }
        userErrors {
          field
          message
        }
      }
    }`,
    {
      input: [
        {
          filename: normalizedFilename,
          mimeType,
          resource: 'IMAGE',
          httpMethod: 'POST',
          fileSize: String(Buffer.from(file, 'base64').byteLength),
        },
      ],
    },
  );

  const stagedErrors = stagedData.stagedUploadsCreate.userErrors ?? [];
  if (stagedErrors.length > 0) {
    throw new Error(stagedErrors.map((error) => error.message.trim()).filter(Boolean).join('; ') || 'Shopify staged upload failed.');
  }

  const stagedTarget = stagedData.stagedUploadsCreate.stagedTargets[0];
  if (!stagedTarget?.url || !stagedTarget.resourceUrl) {
    throw new Error('Shopify did not return a staged upload target.');
  }

  const formData = new FormData();
  stagedTarget.parameters.forEach((parameter) => {
    formData.append(parameter.name, parameter.value);
  });
  formData.append('file', new Blob([Buffer.from(file, 'base64')], { type: mimeType || 'image/jpeg' }), normalizedFilename);

  const stagedUploadResponse = await fetch(stagedTarget.url, {
    method: 'POST',
    body: formData,
  });

  if (!stagedUploadResponse.ok) {
    throw new Error(`Shopify staged binary upload failed (${stagedUploadResponse.status}).`);
  }

  const fileCreateData = await graphQlRequest<{
    fileCreate: {
      files: Array<{
        id?: string | null;
        fileStatus?: string | null;
        image?: {
          url?: string | null;
        } | null;
        preview?: {
          image?: {
            url?: string | null;
          } | null;
        } | null;
      }>;
      userErrors: Array<{ message: string }>;
    };
  }>(
    `mutation CreateShopifyImageFile($files: [FileCreateInput!]!) {
      fileCreate(files: $files) {
        files {
          ... on MediaImage {
            id
            fileStatus
            image {
              url
            }
            preview {
              image {
                url
              }
            }
          }
        }
        userErrors {
          field
          message
        }
      }
    }`,
    {
      files: [
        {
          alt: alt?.trim() || undefined,
          contentType: 'IMAGE',
          originalSource: stagedTarget.resourceUrl,
        },
      ],
    },
  );

  const fileCreateErrors = fileCreateData.fileCreate.userErrors ?? [];
  if (fileCreateErrors.length > 0) {
    throw new Error(fileCreateErrors.map((error) => error.message.trim()).filter(Boolean).join('; ') || 'Shopify rejected the uploaded image.');
  }

  const createdFile = fileCreateData.fileCreate.files[0];
  const url = createdFile?.image?.url?.trim() || createdFile?.preview?.image?.url?.trim() || stagedTarget.resourceUrl;
  if (!createdFile?.id || !url) {
    throw new Error('Shopify uploaded the image but returned no file URL.');
  }

  return {
    id: createdFile.id,
    url,
  };
}
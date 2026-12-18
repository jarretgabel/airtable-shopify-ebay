import {
  SHOPIFY_PRODUCT_SET_MUTATION,
  SHOPIFY_SEARCH_TAXONOMY_CATEGORIES_QUERY,
  SHOPIFY_UNIFIED_PRODUCT_SET_DOCS_EXAMPLE,
} from '@/components/approval/listingApprovalShopifyConstants';
import { EBAY_DRAFT_PAYLOAD_DOCS_EXAMPLE } from '@/components/approval/listingApprovalEbayConstants';
import {
  cautionInlineBannerClass,
  detailDisclosureBodyClass,
  detailDisclosureClass,
  detailDisclosureSummaryClass,
  detailPreBlockClass,
  infoInlineBannerClass,
  successInlineBannerClass,
  warningInlineBannerClass,
} from '@/components/tabs/uiClasses';
import type { ShopifyUnifiedProductSetRequest } from '@/services/shopify';

interface ShopifyFieldResolutionSummary {
  sourceFieldName: string;
  sourceType: string;
}

interface ShopifyCategoryIdResolutionSummary {
  sourceFieldName: string;
  value: string;
}

interface ShopifyCategoryResolutionSummary {
  error?: string;
  match?: {
    fullName?: string;
    id?: string;
  } | null;
  status: string;
}

export interface ShopifyPayloadDebug {
  collectionsToJoin: string[];
  conditionMetafieldValue: string;
  metafieldsCount: number;
  tags: string[];
}

export interface ShopifyApprovalPayloadPreviewData {
  isShopifyPayloadPreviewContext: boolean;
  shopifyProductSetRequest: ShopifyUnifiedProductSetRequest | null;
}

export interface EbayApprovalPayloadPreviewData {
  isEbayPayloadPreviewContext: boolean;
  ebayDraftPayloadBundle: unknown | null;
}

export interface EbayApprovalPayloadDetailsProps extends EbayApprovalPayloadPreviewData {
  ebayLocationSyncPreview?: unknown;
}

function stringifyJson(value: unknown, fallback: string) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return fallback;
  }
}

function buildShopifyPayloadDebug(shopifyProductSetRequest: ShopifyUnifiedProductSetRequest | null): ShopifyPayloadDebug {
  if (!shopifyProductSetRequest) {
    return {
      conditionMetafieldValue: '',
      metafieldsCount: 0,
      tags: [],
      collectionsToJoin: [],
    };
  }

  const metafields = shopifyProductSetRequest.input.metafields ?? [];
  const conditionMetafield = metafields.find((metafield) => (
    metafield.namespace.trim().toLowerCase() === 'custom'
    && metafield.key.trim().toLowerCase() === 'condition'
  ));

  return {
    conditionMetafieldValue: conditionMetafield?.value ?? '',
    metafieldsCount: metafields.length,
    tags: shopifyProductSetRequest.input.tags ?? [],
    collectionsToJoin: shopifyProductSetRequest.input.collectionsToJoin ?? [],
  };
}

function buildShopifyDraftCreatePayloadJson(
  shopifyProductSetRequest: ShopifyUnifiedProductSetRequest | null,
  currentPageShopifyBodyHtml: string,
) {
  if (!shopifyProductSetRequest) return '';

  const dedupedMetafields = new Map<string, NonNullable<ShopifyUnifiedProductSetRequest['input']['metafields']>[number]>();
  dedupedMetafields.set('custom:condition', {
    namespace: 'custom',
    key: 'condition',
    type: 'single_line_text_field',
    value: 'Pre-Owned',
  });

  (shopifyProductSetRequest.input.metafields ?? []).forEach((metafield) => {
    const namespace = metafield?.namespace?.trim();
    const key = metafield?.key?.trim();
    const type = metafield?.type?.trim();
    const value = metafield?.value?.trim();
    if (!namespace || !key || !type || !value) return;

    dedupedMetafields.set(`${namespace.toLowerCase()}:${key.toLowerCase()}`, {
      ...metafield,
      namespace,
      key,
      type,
      value,
    });
  });

  const previewVariables: ShopifyUnifiedProductSetRequest = {
    ...shopifyProductSetRequest,
    input: {
      ...shopifyProductSetRequest.input,
      descriptionHtml: currentPageShopifyBodyHtml.trim() || shopifyProductSetRequest.input.descriptionHtml,
      metafields: Array.from(dedupedMetafields.values()),
      tags: shopifyProductSetRequest.input.tags ?? [],
      collectionsToJoin: shopifyProductSetRequest.input.collectionsToJoin ?? [],
    },
  };

  return stringifyJson({
    operationName: 'ProductSet',
    query: SHOPIFY_PRODUCT_SET_MUTATION,
    variables: previewVariables,
  }, '{\n  "error": "Unable to serialize payload"\n}');
}

function buildShopifyCategorySyncPreviewJson({
  isShopifyPayloadPreviewContext,
  shopifyCategoryLookupValue,
  currentPageCategoryIdResolution,
  shopifyCategoryResolution,
}: {
  isShopifyPayloadPreviewContext: boolean;
  shopifyCategoryLookupValue: string;
  currentPageCategoryIdResolution: ShopifyCategoryIdResolutionSummary;
  shopifyCategoryResolution: ShopifyCategoryResolutionSummary;
}) {
  if (!isShopifyPayloadPreviewContext) return '';
  if (!shopifyCategoryLookupValue.trim()) return '';
  if (currentPageCategoryIdResolution.value.trim() || shopifyCategoryResolution.match?.id) return '';

  return stringifyJson({
    operationName: 'SearchTaxonomyCategories',
    query: SHOPIFY_SEARCH_TAXONOMY_CATEGORIES_QUERY,
    variables: {
      search: shopifyCategoryLookupValue,
      first: 10,
    },
    note: 'Only needed when the current page value is a taxonomy breadcrumb instead of a category GID.',
  }, '{\n  "error": "Unable to serialize GraphQL preview"\n}');
}

function buildEbayExactRequestJson(
  isEbayPayloadPreviewContext: boolean,
  ebayDraftPayloadBundle: unknown | null,
  ebayLocationSyncPreview: unknown,
): string {
  if (!isEbayPayloadPreviewContext || !ebayDraftPayloadBundle) return '';

  const bundle = typeof ebayDraftPayloadBundle === 'object' && ebayDraftPayloadBundle !== null
    ? ebayDraftPayloadBundle as Record<string, unknown>
    : { payload: ebayDraftPayloadBundle };
  return stringifyJson({
    inventoryLocationSync: ebayLocationSyncPreview,
    ...bundle,
  }, '{\n  "error": "Unable to serialize payload"\n}');
}

const SHOPIFY_CREATE_PAYLOAD_DOCS_JSON = stringifyJson(SHOPIFY_UNIFIED_PRODUCT_SET_DOCS_EXAMPLE, '{\n  "input": {}\n}');
const EBAY_PAYLOAD_DOCS_JSON = stringifyJson(EBAY_DRAFT_PAYLOAD_DOCS_EXAMPLE, '{\n  "inventoryItem": {},\n  "offer": {}\n}');

export interface ShopifyApprovalPayloadDetailsProps extends ShopifyApprovalPayloadPreviewData {
  currentPageShopifyBodyHtml: string;
  inventorySyncTargets?: Array<{ sku?: string; position: number; quantity: number }>;
  currentPageProductDescriptionResolution: ShopifyFieldResolutionSummary;
  currentPageProductDescription: string;
  currentPageProductCategoryResolution: ShopifyFieldResolutionSummary;
  currentPageCategoryIdResolution: ShopifyCategoryIdResolutionSummary;
  shopifyCategoryLookupValue: string;
  shopifyCategoryResolution: ShopifyCategoryResolutionSummary;
}

interface ListingApprovalRecordPayloadPanelsProps extends ShopifyApprovalPayloadDetailsProps, EbayApprovalPayloadDetailsProps {
  approvalChannel: 'shopify' | 'ebay' | 'combined';
}

export function ShopifyApprovalPayloadDetails({
  currentPageShopifyBodyHtml,
  currentPageProductDescriptionResolution,
  currentPageProductDescription,
  currentPageProductCategoryResolution,
  currentPageCategoryIdResolution,
  shopifyCategoryLookupValue,
  shopifyCategoryResolution,
  isShopifyPayloadPreviewContext,
  shopifyProductSetRequest,
  inventorySyncTargets = [],
}: ShopifyApprovalPayloadDetailsProps) {
  const shopifyPayloadDebug = buildShopifyPayloadDebug(shopifyProductSetRequest);
  const shopifyDraftCreatePayloadJson = buildShopifyDraftCreatePayloadJson(shopifyProductSetRequest, currentPageShopifyBodyHtml);
  const shopifyCategorySyncPreviewJson = buildShopifyCategorySyncPreviewJson({
    isShopifyPayloadPreviewContext,
    shopifyCategoryLookupValue,
    currentPageCategoryIdResolution,
    shopifyCategoryResolution,
  });

  return (
    <>
      <details className={`mt-4 ${detailDisclosureClass}`}>
        <summary className={detailDisclosureSummaryClass}>
          Shopify Create Listing API Payload (Exact Request)
        </summary>
        <div className={detailDisclosureBodyClass}>
          <p className="m-0 mb-2 text-xs text-[var(--muted)]">
            This is the exact GraphQL ProductSet request. After it succeeds, the publish Lambda separately syncs available quantities to a Shopify location.
          </p>
          <div className={`${warningInlineBannerClass} mb-2 px-2 py-2 text-xs text-[var(--chip-warning-ink)]`}>
            <p className="m-0 font-semibold text-[var(--chip-warning-ink)]">Description Source Debug</p>
            <p className="m-0 mt-1">Field: <code>{currentPageProductDescriptionResolution.sourceFieldName || '(none)'}</code></p>
            <p className="m-0 mt-1">Match: <code>{currentPageProductDescriptionResolution.sourceType}</code></p>
            <p className="m-0 mt-1">Resolved Length: <code>{String(currentPageProductDescription.length)}</code></p>
            <p className="m-0 mt-1">Rendered Body Length: <code>{String(currentPageShopifyBodyHtml.length)}</code></p>
          </div>
          <div className={`${infoInlineBannerClass} mb-2 px-2 py-2 text-xs text-[var(--chip-info-ink)]`}>
            <p className="m-0 font-semibold text-[var(--chip-info-ink)]">Category Sync Debug</p>
            <p className="m-0 mt-1">Category Field: <code>{currentPageProductCategoryResolution.sourceFieldName || '(none)'}</code></p>
            <p className="m-0 mt-1">Category Match: <code>{currentPageProductCategoryResolution.sourceType}</code></p>
            <p className="m-0 mt-1">Category ID Field: <code>{currentPageCategoryIdResolution.sourceFieldName || '(none)'}</code></p>
            <p className="m-0 mt-1">Lookup Value: <code>{shopifyCategoryLookupValue || '(none)'}</code></p>
            <p className="m-0 mt-1">Resolution Status: <code>{shopifyCategoryResolution.status}</code></p>
            <p className="m-0 mt-1">Resolved Category ID: <code>{currentPageCategoryIdResolution.value || shopifyCategoryResolution.match?.id || '(unresolved)'}</code></p>
            <p className="m-0 mt-1">Resolved Category Name: <code>{shopifyCategoryResolution.match?.fullName || shopifyCategoryResolution.error || '(unresolved)'}</code></p>
          </div>
          <div className={`${infoInlineBannerClass} mb-2 px-2 py-2 text-xs text-[var(--chip-info-ink)]`}>
            <p className="m-0 font-semibold text-[var(--chip-info-ink)]">Location-Aware Inventory Sync</p>
            <p className="m-0 mt-1">After ProductSet succeeds, the publish Lambda sets each variant's available quantity with a separate Shopify inventory-level request. It uses <code>SHOPIFY_INVENTORY_LOCATION_ID</code> when configured; otherwise it selects the first active location using <code>read_locations</code>. Quantity updates require <code>write_inventory</code>. Sync failures are reported as publish warnings.</p>
          </div>
          <div className={`${successInlineBannerClass} mb-2 px-2 py-2 text-xs text-[var(--chip-success-ink)]`}>
            <p className="m-0 font-semibold text-[var(--chip-success-ink)]">Payload Field Debug</p>
            <p className="m-0 mt-1">Tags: <code>{shopifyPayloadDebug.tags.length > 0 ? shopifyPayloadDebug.tags.join(', ') : '(none)'}</code></p>
            <p className="m-0 mt-1">Collections: <code>{shopifyPayloadDebug.collectionsToJoin.length > 0 ? shopifyPayloadDebug.collectionsToJoin.join(', ') : '(none)'}</code></p>
            <p className="m-0 mt-1">Metafields Count: <code>{String(shopifyPayloadDebug.metafieldsCount)}</code></p>
            <p className="m-0 mt-1">custom.condition: <code>{shopifyPayloadDebug.conditionMetafieldValue || '(missing)'}</code></p>
          </div>
          {!shopifyDraftCreatePayloadJson && (
            <div className={`${cautionInlineBannerClass} mb-2 px-2 py-2 text-xs text-[var(--chip-danger-ink)]`}>
              <p className="m-0 font-semibold text-[var(--chip-danger-ink)]">Shopify payload preview unavailable</p>
              <p className="m-0 mt-1">The latest Shopify preview response did not include a payload. The fallback JSON below is a placeholder, not the live request.</p>
            </div>
          )}
          <p className="m-0 mb-2 text-xs text-[var(--muted)]">GraphQL <code>productSet</code> request</p>
          <pre className={detailPreBlockClass}>{shopifyDraftCreatePayloadJson || '{\n  "query": "",\n  "variables": {\n    "input": {}\n  }\n}'}</pre>
          <p className="m-0 mb-2 mt-3 text-xs text-[var(--muted)]">Location inventory update plan (after ProductSet)</p>
          <p className="m-0 mb-2 text-xs text-[var(--muted)]">
            Inventory item IDs and the configured or first-active location are resolved by the Lambda during publish.
          </p>
          <pre className={detailPreBlockClass}>{stringifyJson({
            method: 'POST',
            path: '/admin/api/2024-04/inventory_levels/set.json',
            location_id: 'resolved at publish',
            updates: inventorySyncTargets.map((target) => ({
              sku: target.sku,
              position: target.position,
              inventory_item_id: 'resolved from Shopify variant after ProductSet',
              available: target.quantity,
            })),
          }, '{\n  "updates": []\n}')}</pre>
          {shopifyCategorySyncPreviewJson && (
            <>
              <p className="m-0 mb-2 mt-3 text-xs text-[var(--muted)]">Optional taxonomy lookup query</p>
              <pre className={detailPreBlockClass}>{shopifyCategorySyncPreviewJson}</pre>
            </>
          )}
        </div>
      </details>

      <details className={`mt-4 ${detailDisclosureClass}`}>
        <summary className={detailDisclosureSummaryClass}>
          Shopify Create Listing API Payload (Docs Example)
        </summary>
        <div className={detailDisclosureBodyClass}>
          <p className="m-0 mb-2 text-xs text-[var(--muted)]">
            Reference example showing the expected GraphQL request envelope sent to Shopify for create/update listing.
          </p>
          <pre className={detailPreBlockClass}>{SHOPIFY_CREATE_PAYLOAD_DOCS_JSON}</pre>
        </div>
      </details>
    </>
  );
}

export function EbayApprovalPayloadDetails({
  isEbayPayloadPreviewContext,
  ebayDraftPayloadBundle,
  ebayLocationSyncPreview,
}: EbayApprovalPayloadDetailsProps) {
  const ebayDraftPayloadBundleJson = buildEbayExactRequestJson(
    isEbayPayloadPreviewContext,
    ebayDraftPayloadBundle,
    ebayLocationSyncPreview,
  );

  return (
    <>
      <details className={`mt-4 ${detailDisclosureClass}`}>
        <summary className={detailDisclosureSummaryClass}>
          eBay Create Listing API Payload (Exact Request)
        </summary>
        <div className={detailDisclosureBodyClass}>
          <p className="m-0 mb-2 text-xs text-[var(--muted)]">
            Live Inventory Location, Inventory Item, and Offer request bodies. eBay calls the HTML field <strong>listingDescription</strong>; postal code is sent in <strong>inventoryLocationSync</strong> before the offer is published.
          </p>
          {!ebayDraftPayloadBundleJson && (
            <div className={`${cautionInlineBannerClass} mb-2 px-2 py-2 text-xs text-[var(--chip-danger-ink)]`}>
              <p className="m-0 font-semibold text-[var(--chip-danger-ink)]">eBay payload preview unavailable</p>
              <p className="m-0 mt-1">The latest eBay preview response did not include a payload. The fallback JSON below is a placeholder, not the live request.</p>
            </div>
          )}
          <pre className={detailPreBlockClass}>{ebayDraftPayloadBundleJson || '{\n  "inventoryItem": {},\n  "offer": {}\n}'}</pre>
        </div>
      </details>

      <details className={`mt-4 ${detailDisclosureClass}`}>
        <summary className={detailDisclosureSummaryClass}>
          eBay Create Listing API Payload (Docs Example)
        </summary>
        <div className={detailDisclosureBodyClass}>
          <p className="m-0 mb-2 text-xs text-[var(--muted)]">
            Reference example for typical Sell Inventory API inventory item and offer request bodies.
          </p>
          <pre className={detailPreBlockClass}>{EBAY_PAYLOAD_DOCS_JSON}</pre>
        </div>
      </details>
    </>
  );
}

export function ListingApprovalRecordPayloadPanels({
  approvalChannel,
  currentPageShopifyBodyHtml,
  currentPageProductDescriptionResolution,
  currentPageProductDescription,
  currentPageProductCategoryResolution,
  currentPageCategoryIdResolution,
  shopifyCategoryLookupValue,
  shopifyCategoryResolution,
  isShopifyPayloadPreviewContext,
  shopifyProductSetRequest,
  inventorySyncTargets = [],
  isEbayPayloadPreviewContext,
  ebayDraftPayloadBundle,
}: ListingApprovalRecordPayloadPanelsProps) {
  return (
    <>
      {approvalChannel === 'shopify' && (
        <ShopifyApprovalPayloadDetails
          currentPageShopifyBodyHtml={currentPageShopifyBodyHtml}
          currentPageProductDescriptionResolution={currentPageProductDescriptionResolution}
          currentPageProductDescription={currentPageProductDescription}
          currentPageProductCategoryResolution={currentPageProductCategoryResolution}
          currentPageCategoryIdResolution={currentPageCategoryIdResolution}
          shopifyCategoryLookupValue={shopifyCategoryLookupValue}
          shopifyCategoryResolution={shopifyCategoryResolution}
          isShopifyPayloadPreviewContext={isShopifyPayloadPreviewContext}
          shopifyProductSetRequest={shopifyProductSetRequest}
          inventorySyncTargets={inventorySyncTargets}
        />
      )}

      {approvalChannel === 'ebay' && (
        <EbayApprovalPayloadDetails
          isEbayPayloadPreviewContext={isEbayPayloadPreviewContext}
          ebayDraftPayloadBundle={ebayDraftPayloadBundle}
        />
      )}
    </>
  );
}
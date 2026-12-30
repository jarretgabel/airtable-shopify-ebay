import { getConfiguredRecord } from '../../store/index.js';
import {
  buildEbayDraftPayloadBundleFromApprovalFields,
} from '../ebay/approvalDraft.js';
import { getRuntimeConfig, pushApprovalBundleToEbay } from '../ebay/client.js';
import { getField } from '../ebay/approvalShared.js';
import type {
  ApprovalPublishExecutionResult,
  ApprovalPublishRequest as ExecuteApprovalPublishParams,
} from '../../shared/contracts/approval.js';
import { assertListingReviewed } from './listingReviewGuard.js';
import { normalizeApprovalFields } from './normalize.js';
import {
  publishApprovalListingToShopify,
} from '../shopify/approvalPublish.js';

interface ExecuteApprovalPublishDependencies {
  publishApprovalListingToShopify: typeof publishApprovalListingToShopify;
  getConfiguredRecord: typeof getConfiguredRecord;
  normalizeApprovalFields: typeof normalizeApprovalFields;
  buildEbayDraftPayloadBundleFromApprovalFields: typeof buildEbayDraftPayloadBundleFromApprovalFields;
  pushApprovalBundleToEbay: typeof pushApprovalBundleToEbay;
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function executeApprovalPublish(
  params: ExecuteApprovalPublishParams,
  dependencies: ExecuteApprovalPublishDependencies = {
    publishApprovalListingToShopify,
    getConfiguredRecord,
    normalizeApprovalFields,
    buildEbayDraftPayloadBundleFromApprovalFields,
    pushApprovalBundleToEbay,
  },
): Promise<ApprovalPublishExecutionResult> {
  const result: ApprovalPublishExecutionResult = {
    target: params.target,
    failures: [],
  };

  let resolvedFieldsPromise: Promise<Record<string, unknown>> | null = null;
  let normalizedPromise: Promise<Awaited<ReturnType<typeof normalizeApprovalFields>> | null> | null = null;

  const getResolvedFields = async (): Promise<Record<string, unknown>> => {
    if (!resolvedFieldsPromise) {
      resolvedFieldsPromise = dependencies.getConfiguredRecord(params.source, params.recordId).then((record) => ({
        ...((record.fields ?? {}) as Record<string, unknown>),
        ...(params.fields ?? {}),
      }));
    }

    return resolvedFieldsPromise;
  };

  const getNormalizedResult = async () => {
    if (!normalizedPromise) {
      normalizedPromise = getResolvedFields()
        .then((fields) => dependencies.normalizeApprovalFields({
          target: params.target,
          fields,
        }))
        .catch(() => null);
    }

    return normalizedPromise;
  };

  if (params.target === 'shopify' || params.target === 'both') {
    try {
      const [fields, normalized] = await Promise.all([getResolvedFields(), getNormalizedResult()]);
      result.shopify = await dependencies.publishApprovalListingToShopify({
        source: params.source,
        recordId: params.recordId,
        productIdFieldName: params.productIdFieldName,
        fields,
        preview: normalized?.shopify,
      });
    } catch (error) {
      result.failures.push({
        target: 'shopify',
        message: toMessage(error),
      });
    }
  }

  if (params.target === 'ebay' || params.target === 'both') {
    try {
      const [resolvedFields, normalized] = await Promise.all([getResolvedFields(), getNormalizedResult()]);
      const bundle = normalized?.ebay?.draftPayloadBundle ?? dependencies.buildEbayDraftPayloadBundleFromApprovalFields(resolvedFields);
      const { listingDescription } = bundle.offer as { listingDescription?: unknown };
      assertListingReviewed({
        target: 'ebay',
        fields: resolvedFields,
        recordId: params.recordId,
        bodyHtml: typeof listingDescription === 'string' ? listingDescription : null,
      });
      const itemPostalCode = getField(resolvedFields, [
        'Item Zip Code',
        'Item Postal Code',
        'Location Zip Code',
        'Location Postal Code',
      ]);
      const defaultPublishSetup = params.publishSetup ?? getRuntimeConfig().publishSetup;
      const publishSetup = itemPostalCode
        ? {
            ...defaultPublishSetup,
            locationConfig: {
              ...defaultPublishSetup.locationConfig,
              postalCode: itemPostalCode,
            },
          }
        : defaultPublishSetup;
      const ebayResult = await dependencies.pushApprovalBundleToEbay({
        inventoryItem: bundle.inventoryItem,
        offer: bundle.offer,
      }, publishSetup);
      result.ebay = {
        ...ebayResult,
        mode: ebayResult.wasExistingOffer ? 'updated' : 'created',
      };
    } catch (error) {
      result.failures.push({
        target: 'ebay',
        message: toMessage(error),
      });
    }
  }

  return result;
}
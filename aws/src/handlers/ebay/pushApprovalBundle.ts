import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { requireRouteAccess } from '../../shared/access.js';
import { getStatusCode, toApiErrorBody } from '../../shared/errors.js';
import { getRequestOrigin, jsonError, jsonOk, requireJsonBody } from '../../shared/http.js';
import { logError, logInfo } from '../../shared/logging.js';
import { assertListingReviewed } from '../../providers/approval/listingReviewGuard.js';
import { pushApprovalBundleToEbay, type EbayPublishSetup } from '../../providers/ebay/client.js';
import { buildEbayDraftPayloadBundleFromApprovalFields } from '../../providers/ebay/approvalDraft.js';
import { getConfiguredRecord, type ConfiguredRecordsSource } from '../../store/index.js';

interface PushApprovalBundleBody {
  bundle?: {
    inventoryItem?: Record<string, unknown>;
    offer?: Record<string, unknown>;
  };
  publishSetup?: EbayPublishSetup;
  source?: ConfiguredRecordsSource;
  recordId?: string;
}

interface PushApprovalBundleDependencies {
  pushApprovalBundleToEbay: typeof pushApprovalBundleToEbay;
  buildEbayDraftPayloadBundleFromApprovalFields: typeof buildEbayDraftPayloadBundleFromApprovalFields;
  getConfiguredRecord: typeof getConfiguredRecord;
  requireRouteAccess?: typeof requireRouteAccess;
}

export function createHandler(dependencies: PushApprovalBundleDependencies = {
  pushApprovalBundleToEbay,
  buildEbayDraftPayloadBundleFromApprovalFields,
  getConfiguredRecord,
}) {
  return async function pushApprovalBundleHandler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
    const origin = getRequestOrigin(event);
    try {
      await (dependencies.requireRouteAccess ?? requireRouteAccess)(event);
      const body = requireJsonBody<PushApprovalBundleBody>(event, 'ebay', 'INVALID_EBAY_REQUEST_BODY');

      const suppliedBundle = body.bundle?.inventoryItem && body.bundle?.offer ? body.bundle : null;
      const recordFields = !suppliedBundle && body.source && body.recordId
        ? (await dependencies.getConfiguredRecord(body.source, body.recordId)).fields as Record<string, unknown>
        : null;
      const resolvedBundle = suppliedBundle
        ?? (recordFields ? dependencies.buildEbayDraftPayloadBundleFromApprovalFields(recordFields) : null);

      if (!resolvedBundle?.inventoryItem || !resolvedBundle?.offer) {
        return jsonError(400, toApiErrorBody('ebay', new Error('Provide bundle.inventoryItem and bundle.offer or source and recordId'), 'INVALID_EBAY_APPROVAL_BUNDLE'), { origin });
      }

      // A caller-supplied bundle has no source fields, so check the text eBay would receive.
      const product = resolvedBundle.inventoryItem.product as Record<string, unknown> | undefined;
      const { listingDescription } = resolvedBundle.offer as { listingDescription?: unknown };
      assertListingReviewed({
        target: 'ebay',
        fields: recordFields ?? { Title: product?.title, Description: product?.description },
        recordId: body.recordId,
        bodyHtml: typeof listingDescription === 'string' ? listingDescription : null,
      });

      const result = await dependencies.pushApprovalBundleToEbay({
        inventoryItem: resolvedBundle.inventoryItem,
        offer: resolvedBundle.offer,
      }, body.publishSetup);
      logInfo('Pushed approval bundle to eBay', { sku: result.sku, offerId: result.offerId, listingId: result.listingId });
      return jsonOk(result, { origin });
    } catch (error) {
      logError('Failed to push approval bundle to eBay', error);
      return jsonError(getStatusCode(error), toApiErrorBody('ebay', error, 'EBAY_PUSH_APPROVAL_BUNDLE_FAILED'), { origin });
    }
  };
}

export const handler = createHandler();
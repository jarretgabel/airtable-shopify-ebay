import { LoadingSurface } from '@/components/app/StateSurfaces';
import { Suspense, lazy, useMemo } from 'react';
import { ApprovalFormFields } from '@/components/approval/ApprovalFormFields';
import { ShopifySeoFieldsEditor, SHOPIFY_SEO_DESCRIPTION_FIELD_NAME, SHOPIFY_SEO_TITLE_FIELD_NAME } from '@/components/approval/ShopifySeoFieldsEditor';
import { ShopifySmartCollectionsPreview } from '@/components/approval/ShopifySmartCollectionsPreview';
import { BodyHtmlPreview } from '@/components/approval/BodyHtmlPreview';
import { AppPageSectionSurface } from '@/components/app/AppPageSectionSurface';
import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import { isDeveloperRole } from '@/auth/roleAccess';
import { DrawerStatusIcon } from '@/components/approval/listingApprovalRequiredFieldHelpers';
import {
  isShopifyAdvancedOptionField,
  isShopifyBodyDescriptionField,
} from '@/components/approval/approvalFormFieldsShopifyHelpersBasic';
import {
  detailDisclosureBodyClass,
  detailDisclosureClass,
  detailDisclosureSummaryClass,
  detailPreBlockClass,
} from '@/components/tabs/uiClasses';
import type { ListingApprovalCombinedShopifySectionProps } from '@/components/approval/listingApprovalCombinedSectionTypes';
import { useAuthStore } from '@/stores/auth/authStore';
import { buildShopifyPreviewProduct } from '@/services/shopifyPreviewProduct';

const ShopifyApprovalPayloadDetails = lazy(async () => ({
  default: (await import('@/components/approval/ListingApprovalRecordPayloadPanels')).ShopifyApprovalPayloadDetails,
}));
const SHOPIFY_SEO_FIELD_NAMES = new Set([SHOPIFY_SEO_TITLE_FIELD_NAME, SHOPIFY_SEO_DESCRIPTION_FIELD_NAME].map((name) => name.toLowerCase()));
const SHOPIFY_CONDITION_METAFIELD_VALUE_FIELD = 'Shopify Condition Metafield Value';

function ShopifyPayloadFallback() {
  return (
    <LoadingSurface message="Loading Shopify payload preview..." />
  );
}

export function ListingApprovalCombinedShopifySection({
  sectionId,
  selectedRecord,
  approvedFieldName,
  formValues,
  fieldKinds,
  listingFormatOptions,
  listingDurationOptions,
  saving,
  setFormValue,
  setDerivedFormValue,
  writableFieldNames,
  originalFieldValues,
  combinedShopifyOnlyFieldNames,
  shopifyRequiredFieldNames,
  shopifyDrawerRequiredStatus,
  currentPageShopifyBodyHtml,
  currentPageShopifyTagValues,
  currentPageShopifyCollectionIds,
  currentPageShopifyCollectionLabelsById,
  selectedEbayTemplateId,
  setSelectedEbayTemplateId,
  combinedShopifyBodyHtmlFieldName,
  combinedShopifyBodyHtmlValue,
  currentPageProductDescriptionResolution,
  currentPageProductDescription,
  currentPageProductCategoryResolution,
  currentPageCategoryIdResolution,
  shopifyCategoryLookupValue,
  shopifyCategoryResolution,
  isShopifyPayloadPreviewContext,
  shopifyProductSetRequest,
}: ListingApprovalCombinedShopifySectionProps) {
  // Group advanced Shopify variant fields for separate rendering with clear labels
  const standardShopifyFieldNames = combinedShopifyOnlyFieldNames.filter((fieldName) => {
    if (isShopifyAdvancedOptionField(fieldName)) return false;
    if (isShopifyBodyDescriptionField(fieldName)) return false;
    if (SHOPIFY_SEO_FIELD_NAMES.has(fieldName.trim().toLowerCase())) return false;
    return true;
  });
  const advancedShopifyFieldNames = Array.from(new Set([
    ...combinedShopifyOnlyFieldNames.filter((fieldName) => isShopifyAdvancedOptionField(fieldName)),
    SHOPIFY_CONDITION_METAFIELD_VALUE_FIELD,
  ]));
  const displayedShopifyBodyHtml = currentPageShopifyBodyHtml || combinedShopifyBodyHtmlValue;
  const { product: previewProduct, error: previewError } = useMemo(
    () => buildShopifyPreviewProduct({ ...selectedRecord.fields, ...formValues }),
    [formValues, selectedRecord.fields],
  );
  const inventorySyncTargets = useMemo(() => {
    return (previewProduct?.variants ?? []).flatMap((variant, index) => {
      const quantity = Number.isFinite(variant.inventory_quantity)
        ? Math.max(0, Math.trunc(Number(variant.inventory_quantity)))
        : undefined;
      if (quantity === undefined) return [];

      return [{
        sku: variant.sku?.trim() || undefined,
        position: Number.isFinite(variant.position) ? Number(variant.position) : index + 1,
        quantity,
      }];
    });
  }, [previewProduct]);
  const showDeveloperPayloadPanels = useAuthStore((state) => {
    const currentUser = state.users.find((user) => user.id === state.currentUserId);
    return currentUser ? isDeveloperRole(currentUser.role) : false;
  });

  return (
    <AppPageSectionSurface flat id={sectionId} className="scroll-mt-32 space-y-4">
      <AppSectionTitle
        titleClassName="text-xl"
        title="Shopify-Specific Fields"
        actions={shopifyDrawerRequiredStatus.hasRequired ? <DrawerStatusIcon allFilled={shopifyDrawerRequiredStatus.allFilled} /> : null}
      />
      {previewError && (
        <p role="alert" className="mb-4 mt-0 text-sm text-[var(--chip-danger-ink)]">This item can&apos;t be published to Shopify yet. {previewError}</p>
      )}
      <div>
        {standardShopifyFieldNames.length > 0 && (
          <ApprovalFormFields
            recordId={selectedRecord.id}
            approvalChannel="shopify"
            isCombinedApproval
            showWorkflowImageSelector={false}
            forceShowShopifyCollectionsEditor
            allFieldNames={standardShopifyFieldNames}
            writableFieldNames={writableFieldNames}
            requiredFieldNames={shopifyRequiredFieldNames}
            shopifyRequiredFieldNames={shopifyRequiredFieldNames}
            ebayRequiredFieldNames={[]}
            approvedFieldName={approvedFieldName}
            formValues={formValues}
            fieldKinds={fieldKinds}
            listingFormatOptions={listingFormatOptions}
            listingDurationOptions={listingDurationOptions}
            saving={saving}
            setFormValue={setFormValue}
            setDerivedFormValue={setDerivedFormValue}
            suppressImageScalarFields
            originalFieldValues={originalFieldValues}
            normalizedBodyHtmlPreview={currentPageShopifyBodyHtml}
            normalizedShopifyTagValues={currentPageShopifyTagValues}
            normalizedShopifyCollectionIds={currentPageShopifyCollectionIds}
            normalizedShopifyCollectionLabelsById={currentPageShopifyCollectionLabelsById}
            selectedEbayTemplateId={selectedEbayTemplateId}
            onEbayTemplateIdChange={setSelectedEbayTemplateId}
          />
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <ShopifySmartCollectionsPreview product={previewProduct} />
        </div>

        {advancedShopifyFieldNames.length > 0 && (
          <details className={`mt-4 ${detailDisclosureClass}`}>
            <summary className={detailDisclosureSummaryClass}>Advanced Shopify Fields</summary>
            <div className={`${detailDisclosureBodyClass} space-y-4`}>
              <ShopifySeoFieldsEditor formValues={formValues} setFormValue={setFormValue} saving={saving} />
              <ApprovalFormFields
                recordId={selectedRecord.id}
                approvalChannel="shopify"
                isCombinedApproval
                showSupplementalEditors={false}
                allFieldNames={advancedShopifyFieldNames}
                writableFieldNames={writableFieldNames}
                requiredFieldNames={shopifyRequiredFieldNames}
                shopifyRequiredFieldNames={shopifyRequiredFieldNames}
                ebayRequiredFieldNames={[]}
                approvedFieldName={approvedFieldName}
                formValues={formValues}
                fieldKinds={fieldKinds}
                listingFormatOptions={listingFormatOptions}
                listingDurationOptions={listingDurationOptions}
                saving={saving}
                setFormValue={setFormValue}
                setDerivedFormValue={setDerivedFormValue}
                suppressImageScalarFields
                originalFieldValues={originalFieldValues}
                normalizedBodyHtmlPreview={currentPageShopifyBodyHtml}
                normalizedShopifyTagValues={currentPageShopifyTagValues}
                normalizedShopifyCollectionIds={currentPageShopifyCollectionIds}
                normalizedShopifyCollectionLabelsById={currentPageShopifyCollectionLabelsById}
                selectedEbayTemplateId={selectedEbayTemplateId}
                onEbayTemplateIdChange={setSelectedEbayTemplateId}
              />
            </div>
          </details>
        )}

        {advancedShopifyFieldNames.length > 0 && (
          <div
            role="separator"
            aria-label="Listing content divider"
            className="mt-5 border-t border-[var(--line)]/80"
          />
        )}

        <details className={`mt-4 ${detailDisclosureClass}`}>
          <summary className={detailDisclosureSummaryClass}>Shopify Body (HTML)</summary>
          <div className={detailDisclosureBodyClass}>
            <p className="m-0 mb-2 text-xs text-[var(--muted)]">Generated from the current Shopify body preview when available, otherwise falls back to the saved field.</p>
            {!combinedShopifyBodyHtmlFieldName && (
              <p className="m-0 mb-2 text-xs text-[var(--muted)]">No Shopify Body HTML field was found for this record.</p>
            )}
            <pre className={`${detailPreBlockClass} max-h-[260px] overflow-auto`}>{displayedShopifyBodyHtml}</pre>
          </div>
        </details>

        <details className={`mt-4 ${detailDisclosureClass}`}>
          <summary className={detailDisclosureSummaryClass}>Shopify Body Rendered</summary>
          <div className={detailDisclosureBodyClass}>
            <BodyHtmlPreview value={displayedShopifyBodyHtml} previewOnly />
          </div>
        </details>

        {showDeveloperPayloadPanels ? (
          <Suspense fallback={<ShopifyPayloadFallback />}>
            <ShopifyApprovalPayloadDetails
              currentPageShopifyBodyHtml={displayedShopifyBodyHtml}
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
          </Suspense>
        ) : null}
      </div>
    </AppPageSectionSurface>
  );
}
import { LoadingSurface } from '@/components/app/StateSurfaces';
import { Suspense, lazy, useRef, useState } from 'react';
import { ApprovalFormFields } from '@/components/approval/ApprovalFormFields';
import {
  isGenericImageAltField,
  isGenericImageUrlField,
  isShopifyImagePayloadField,
} from '@/components/approval/approvalFormFieldsImageHelpers';
import { AppPageSectionSurface } from '@/components/app/AppPageSectionSurface';
import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import { SHOPIFY_SEO_DESCRIPTION_FIELD_NAME, SHOPIFY_SEO_TITLE_FIELD_NAME } from '@/components/approval/ShopifySeoFieldsEditor';
import { collectAiListingFields } from '@/components/approval/aiListingFields';
import { runCategorySuggesters } from '@/components/approval/aiCategorySuggesterRegistry';
import { DrawerStatusIcon } from '@/components/approval/listingApprovalRequiredFieldHelpers';
import { resolveListingApprovalTestingSectionFields } from '@/components/approval/listingApprovalTestingSection';
import { tabFormControlMultilineClass } from '@/components/tabs/uiClasses';
import { isMissingRequiredFieldValue } from '@/components/approval/requiredFieldStatus';
import { CONDITION_FIELD } from '@/stores/approvalStore';
import { generateListingDescription, generateListingKeyFeatures, generateListingSeoText, generateListingTitle } from '@/services/app-api/ai';
import type { ListingApprovalCombinedSharedSectionProps } from '@/components/approval/listingApprovalCombinedSectionTypes';

const KeyFeaturesEditor = lazy(async () => ({
  default: (await import('@/components/approval/KeyFeaturesEditor')).KeyFeaturesEditor,
}));

function CombinedSharedEditorFallback() {
  return (
    <LoadingSurface message="Loading shared editor..." />
  );
}

function normalizeSharedFieldName(fieldName: string): string {
  return fieldName.trim().toLowerCase();
}

const COMBINED_SOURCE_MANAGED_FIELD_NAMES = new Set([
  'sku',
  'make',
  'model',
  'serial number',
  'component type',
  'condition',
  'item condition',
  'shopify condition',
  'shopify rest condition',
  'ebay inventory condition',
  'storage location',
  CONDITION_FIELD.toLowerCase(),
]);

const COMBINED_HIDDEN_KEY_FEATURE_NAMES = ['Make', 'Model', 'Serial Number', 'Condition', 'Component Type', 'Cosmetic Notes', 'Includes', 'Original Box', 'Manual', 'Remote', 'Power Cable', 'Voltage', 'Shipping Weight', 'Shipping Dimensions', 'Audiogon Rating'];

function isSourceManagedCombinedField(fieldName: string): boolean {
  return COMBINED_SOURCE_MANAGED_FIELD_NAMES.has(normalizeSharedFieldName(fieldName));
}

function isListingImageSupportField(fieldName: string): boolean {
  return isGenericImageUrlField(fieldName)
    || isGenericImageAltField(fieldName)
    || isShopifyImagePayloadField(fieldName);
}

function hasWorkflowImageMetadataPayload(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return trimmed.startsWith('[') || trimmed.startsWith('{');
}

function resolveComponentTypeValue(
  formValues: Record<string, string>,
  recordFields: Record<string, unknown>,
): string {
  const formEntry = Object.entries(formValues).find(([fieldName]) => normalizeSharedFieldName(fieldName) === 'component type');
  if (formEntry?.[1]?.trim()) return formEntry[1].trim();

  const recordEntry = Object.entries(recordFields).find(([fieldName]) => normalizeSharedFieldName(fieldName) === 'component type');
  const rawValue = recordEntry?.[1];
  if (typeof rawValue === 'string') return rawValue.trim();
  if (Array.isArray(rawValue)) {
    return rawValue.map((value) => String(value).trim()).filter(Boolean).join(', ');
  }

  return '';
}

export function ListingApprovalCombinedSharedSection({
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
  titleFieldName,
  writableFieldNames,
  originalFieldValues,
  combinedDescriptionFieldName,
  combinedSharedFieldNames,
  combinedRequiredFieldNames,
  shopifyRequiredFieldNames,
  ebayRequiredFieldNames,
  combinedSharedKeyFeaturesFieldName,
  combinedSharedKeyFeaturesSyncFieldNames,
  sharedTestingSourceFieldValues,
  sharedDrawerRequiredStatus,
}: ListingApprovalCombinedSharedSectionProps) {
  const [generatingDescription, setGeneratingDescription] = useState(false);
  const [descriptionError, setDescriptionError] = useState('');

  const [generatingAll, setGeneratingAll] = useState(false);
  const [generateAllError, setGenerateAllError] = useState('');
  const [featuresTrigger, setFeaturesTrigger] = useState(0);
  const featureOverridesRef = useRef<Record<string, string>>({});

  const [generatingTitle, setGeneratingTitle] = useState(false);
  const [titleError, setTitleError] = useState('');

  const collectListingFields = (excludedFieldName: string) => Object.fromEntries(
    Object.entries(formValues).filter(([name, value]) => (
      name !== excludedFieldName
      && name !== SHOPIFY_SEO_TITLE_FIELD_NAME
      && name !== SHOPIFY_SEO_DESCRIPTION_FIELD_NAME
      && typeof value === 'string'
      && value.trim().length > 0
      && value.length <= 1500
      && !/json|html|image|photo|url|^id$|record/i.test(name)
    )),
  );

  // Unless replaceExisting is set, only empty SEO fields are filled so hand-edited SEO text is never overwritten.
  const fillSeoFields = async (kinds: Array<'seoTitle' | 'seoDescription'>, overrides: Record<string, string>, replaceExisting = false): Promise<string> => {
    for (const kind of kinds) {
      const fieldName = kind === 'seoTitle' ? SHOPIFY_SEO_TITLE_FIELD_NAME : SHOPIFY_SEO_DESCRIPTION_FIELD_NAME;
      if (!replaceExisting && (formValues[fieldName] ?? '').trim()) continue;
      try {
        const text = await generateListingSeoText(kind, { ...collectListingFields(fieldName), ...overrides });
        setFormValue(fieldName, text);
      } catch (error) {
        return `The text was generated, but SEO text could not be: ${error instanceof Error ? error.message : 'unknown error'}`;
      }
    }
    return '';
  };

  const handleGenerateDescription = async () => {
    const existingDescription = formValues[combinedDescriptionFieldName] ?? '';
    if (existingDescription.trim() && !window.confirm('Replace the current description with an AI-generated one?')) {
      return;
    }

    setGeneratingDescription(true);
    setDescriptionError('');
    try {
      const description = await generateListingDescription(collectListingFields(combinedDescriptionFieldName), existingDescription);
      setFormValue(combinedDescriptionFieldName, description);
      setDescriptionError(await fillSeoFields(['seoDescription'], { [combinedDescriptionFieldName]: description }));
    } catch (error) {
      setDescriptionError(error instanceof Error ? error.message : 'Could not generate a description.');
    } finally {
      setGeneratingDescription(false);
    }
  };

  const handleGenerateAll = async () => {
    const existingFieldNames = [titleFieldName, combinedDescriptionFieldName, SHOPIFY_SEO_TITLE_FIELD_NAME, SHOPIFY_SEO_DESCRIPTION_FIELD_NAME]
      .filter(Boolean);
    if (
      existingFieldNames.some((fieldName) => (formValues[fieldName] ?? '').trim())
      && !window.confirm('Replace the current title, description and SEO text with AI-generated ones? Key features are only added to, and categories are only filled when empty.')
    ) {
      return;
    }

    setGeneratingAll(true);
    setGenerateAllError('');
    const generated: Record<string, string> = {};
    try {
      if (titleFieldName) {
        generated[titleFieldName] = await generateListingTitle(collectListingFields(titleFieldName), formValues[titleFieldName] ?? '');
        setFormValue(titleFieldName, generated[titleFieldName]);
      }
      if (combinedDescriptionFieldName) {
        generated[combinedDescriptionFieldName] = await generateListingDescription(
          { ...collectListingFields(combinedDescriptionFieldName), ...generated },
          formValues[combinedDescriptionFieldName] ?? '',
        );
        setFormValue(combinedDescriptionFieldName, generated[combinedDescriptionFieldName]);
      }
      if (combinedSharedKeyFeaturesFieldName) {
        featureOverridesRef.current = generated;
        setFeaturesTrigger((count) => count + 1);
      }
      const [seoError, categoryError] = await Promise.all([
        fillSeoFields(['seoTitle', 'seoDescription'], generated, true),
        runCategorySuggesters({ ...collectAiListingFields(formValues), ...generated }),
      ]);
      if (seoError || categoryError) setGenerateAllError(seoError || categoryError);
    } catch (error) {
      setGenerateAllError(error instanceof Error ? error.message : 'Could not generate the listing text.');
    } finally {
      featureOverridesRef.current = {};
      setGeneratingAll(false);
    }
  };

  const handleGenerateTitle = async () => {
    const existingTitle = formValues[titleFieldName] ?? '';
    if (existingTitle.trim() && !window.confirm('Replace the current title with an AI-generated one?')) {
      return;
    }

    setGeneratingTitle(true);
    setTitleError('');
    try {
      const title = await generateListingTitle(collectListingFields(titleFieldName), existingTitle);
      setFormValue(titleFieldName, title);
      setTitleError(await fillSeoFields(['seoTitle'], { [titleFieldName]: title }));
    } catch (error) {
      setTitleError(error instanceof Error ? error.message : 'Could not generate a title.');
    } finally {
      setGeneratingTitle(false);
    }
  };

  const sharedTestingFields = resolveListingApprovalTestingSectionFields(
    Array.from(new Set([
      ...Object.keys(originalFieldValues),
      ...Object.keys(sharedTestingSourceFieldValues),
    ])),
    { includeMissing: true },
  );
  const sharedTestingFieldSet = new Set(sharedTestingFields.map((field) => normalizeSharedFieldName(field.fieldName)));
  const normalizedTitleFieldName = normalizeSharedFieldName(titleFieldName);
  const standardSharedFieldNames = combinedSharedFieldNames.filter((fieldName) => {
    const normalizedFieldName = normalizeSharedFieldName(fieldName);
    return !sharedTestingFieldSet.has(normalizedFieldName) && normalizedFieldName !== normalizedTitleFieldName;
  });
  const sharedQuantityFieldName = standardSharedFieldNames.find((fieldName) => normalizeSharedFieldName(fieldName) === 'quantity')
    ?? standardSharedFieldNames.find((fieldName) => normalizeSharedFieldName(fieldName) === 'qty');
  const sharedFieldKinds = sharedQuantityFieldName
    ? { ...fieldKinds, [sharedQuantityFieldName]: 'number' as const }
    : fieldKinds;
  const regularSharedFieldNames = standardSharedFieldNames.filter(
    (fieldName) => normalizeSharedFieldName(fieldName) !== normalizeSharedFieldName(sharedQuantityFieldName ?? ''),
  );
  const editableSharedFieldNames = regularSharedFieldNames.filter((fieldName) => !isSourceManagedCombinedField(fieldName));
  const imageSupportSharedFieldNames = editableSharedFieldNames.filter(isListingImageSupportField);
  const discoveredImageSupportFieldNames = Array.from(new Set([
    ...Object.keys(originalFieldValues),
    ...Object.keys(formValues),
  ])).filter(isListingImageSupportField);
  const hasWorkflowImageMetadata = hasWorkflowImageMetadataPayload(
    originalFieldValues['Workflow Image Metadata JSON']
      ?? formValues['Workflow Image Metadata JSON']
      ?? originalFieldValues['Workflow Image Metadata']
      ?? formValues['Workflow Image Metadata'],
  );
  const syntheticImageSupportFieldNames = hasWorkflowImageMetadata
    ? ['Images', 'Shopify REST Images JSON']
    : [];
  const imageSupportFieldNames = Array.from(new Set([
    ...imageSupportSharedFieldNames,
    ...discoveredImageSupportFieldNames,
    ...syntheticImageSupportFieldNames,
  ]));
  const postKeyFeaturesSharedFieldNames = editableSharedFieldNames.filter((fieldName) => !isListingImageSupportField(fieldName));
  const componentTypeValue = resolveComponentTypeValue(formValues, selectedRecord.fields);
  const normalizedDescriptionFieldName = normalizeSharedFieldName(combinedDescriptionFieldName);
  const descriptionIsShopifyRequired = shopifyRequiredFieldNames.some(
    (fieldName) => normalizeSharedFieldName(fieldName) === normalizedDescriptionFieldName,
  );
  const descriptionIsEbayRequired = ebayRequiredFieldNames.some(
    (fieldName) => normalizeSharedFieldName(fieldName) === normalizedDescriptionFieldName,
  );
  const descriptionIsRequired = descriptionIsShopifyRequired || descriptionIsEbayRequired;
  const descriptionIsMissing = descriptionIsRequired
    && isMissingRequiredFieldValue(combinedDescriptionFieldName, formValues[combinedDescriptionFieldName]);

  return (
    <AppPageSectionSurface flat id={sectionId} className="scroll-mt-32 space-y-4">
      <div className="space-y-4">
        <AppSectionTitle
          titleClassName="text-xl"
          title="Shared Fields"
          actions={(
            <>
              {(titleFieldName || combinedDescriptionFieldName) && (
                <button
                  type="button"
                  className="rounded-md border border-[var(--accent)] bg-[var(--panel)] px-2.5 py-1 text-[0.68rem] font-semibold text-[var(--ink)] hover:bg-[var(--accent)]/10 disabled:cursor-not-allowed disabled:opacity-60"
                  onClick={() => { void handleGenerateAll(); }}
                  disabled={saving || generatingAll || generatingTitle || generatingDescription}
                >
                  {generatingAll ? 'Generating everything…' : 'Generate all with AI'}
                </button>
              )}
              {sharedDrawerRequiredStatus.hasRequired ? <DrawerStatusIcon allFilled={sharedDrawerRequiredStatus.allFilled} /> : null}
            </>
          )}
        />
        {generateAllError && <p role="alert" className="m-0 -mt-2 text-xs text-[var(--chip-danger-ink)]">{generateAllError}</p>}

        {titleFieldName && (
          <ApprovalFormFields
            recordId={selectedRecord.id}
            approvalChannel="combined"
            isCombinedApproval
            showWorkflowImageSelector={false}
            allFieldNames={[titleFieldName]}
            writableFieldNames={writableFieldNames}
            readOnlyFieldNames={[]}
            requiredFieldNames={combinedRequiredFieldNames}
            shopifyRequiredFieldNames={shopifyRequiredFieldNames}
            ebayRequiredFieldNames={ebayRequiredFieldNames}
            approvedFieldName={approvedFieldName}
            formValues={formValues}
            fieldKinds={sharedFieldKinds}
            listingFormatOptions={listingFormatOptions}
            listingDurationOptions={listingDurationOptions}
            saving={saving}
            setFormValue={setFormValue}
            setDerivedFormValue={setDerivedFormValue}
            suppressImageScalarFields
            originalFieldValues={originalFieldValues}
          />
        )}

        {titleFieldName && (
          <div className="-mt-2 flex items-center gap-3">
            <button
              type="button"
              className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-[0.68rem] font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
              onClick={() => { void handleGenerateTitle(); }}
              disabled={saving || generatingTitle || generatingAll}
            >
              {generatingTitle ? 'Generating…' : 'Generate title with AI'}
            </button>
            <span className="text-xs text-[var(--muted)]">{(formValues[titleFieldName] ?? '').length}/80 characters</span>
            {titleError && <span role="alert" className="text-xs text-[var(--chip-danger-ink)]">{titleError}</span>}
          </div>
        )}

        {combinedDescriptionFieldName && (
          <div className="flex flex-col gap-2">
            <div className={`mb-1 flex items-center gap-2 text-[0.72rem] font-semibold uppercase tracking-[0.08em] ${descriptionIsMissing ? 'text-[var(--required-label-ink)]' : 'text-[var(--muted)]'}`}>
              <label htmlFor="combined-description-field">Description</label>
              {descriptionIsMissing && descriptionIsShopifyRequired && <span className="inline-block rounded-full border border-[var(--required-badge-border)] bg-[var(--required-badge-bg)] px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-[0.06em] text-[var(--required-badge-ink)]">Shopify Required</span>}
              {descriptionIsMissing && descriptionIsEbayRequired && <span className="inline-block rounded-full border border-[var(--required-badge-border)] bg-[var(--required-badge-bg)] px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-[0.06em] text-[var(--required-badge-ink)]">eBay Required</span>}
              <button
                type="button"
                className="ml-auto rounded-md border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-[0.68rem] font-semibold normal-case tracking-normal text-[var(--ink)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
                onClick={() => { void handleGenerateDescription(); }}
                disabled={saving || generatingDescription || generatingAll}
              >
                {generatingDescription ? 'Generating…' : 'Generate with AI'}
              </button>
            </div>
            <textarea
              id="combined-description-field"
              className={`${tabFormControlMultilineClass} min-h-[120px] bg-[var(--panel)] disabled:cursor-not-allowed disabled:opacity-70 ${descriptionIsMissing ? 'border-rose-400/45 bg-rose-500/5 focus:border-rose-300' : ''}`}
              value={formValues[combinedDescriptionFieldName] ?? ''}
              onChange={(event) => setFormValue(combinedDescriptionFieldName, event.target.value)}
              aria-required={descriptionIsRequired}
              aria-invalid={descriptionIsMissing}
              disabled={saving}
            />
            {descriptionError && <span role="alert" className="text-xs text-[var(--chip-danger-ink)]">{descriptionError}</span>}
          </div>
        )}

        {imageSupportFieldNames.length > 0 && (
          <ApprovalFormFields
            recordId={selectedRecord.id}
            approvalChannel="combined"
            isCombinedApproval
            allFieldNames={imageSupportFieldNames}
            writableFieldNames={writableFieldNames}
            readOnlyFieldNames={[]}
            requiredFieldNames={combinedRequiredFieldNames}
            shopifyRequiredFieldNames={shopifyRequiredFieldNames}
            ebayRequiredFieldNames={ebayRequiredFieldNames}
            approvedFieldName={approvedFieldName}
            formValues={formValues}
            fieldKinds={sharedFieldKinds}
            listingFormatOptions={listingFormatOptions}
            listingDurationOptions={listingDurationOptions}
            saving={saving}
            setFormValue={setFormValue}
            setDerivedFormValue={setDerivedFormValue}
            suppressImageScalarFields
            originalFieldValues={originalFieldValues}
          />
        )}

        {combinedSharedKeyFeaturesFieldName && (
          <Suspense fallback={<CombinedSharedEditorFallback />}>
            <KeyFeaturesEditor
              keyFeaturesFieldName={combinedSharedKeyFeaturesFieldName}
              keyFeaturesValue={formValues[combinedSharedKeyFeaturesFieldName] ?? ''}
              setFormValue={setFormValue}
              syncFieldNames={combinedSharedKeyFeaturesSyncFieldNames}
              disabled={saving}
              componentTypeValue={componentTypeValue}
              hiddenFeatureNames={COMBINED_HIDDEN_KEY_FEATURE_NAMES}
              generateTrigger={featuresTrigger}
              onGenerateFeatures={(existingFeatureNames) => generateListingKeyFeatures(
                { ...collectListingFields(combinedSharedKeyFeaturesFieldName), ...featureOverridesRef.current },
                existingFeatureNames,
                COMBINED_HIDDEN_KEY_FEATURE_NAMES,
              )}
              helperNotice={(
                <p className="m-0 leading-5">
                  <span className="font-semibold uppercase tracking-[0.08em]">Automatic Mapping</span>{' '}
                  Make, Model, Serial Number, Condition, Component Type, Cosmetic Notes, Includes, Original Box, Manual, Remote, Power Cable, Voltage, Shipping Weight, Shipping Dimensions, and Audiogon Rating come from the listing record automatically. Add one here only when you need to override the listing value.
                </p>
              )}
            />
          </Suspense>
        )}

        {postKeyFeaturesSharedFieldNames.length > 0 && (
          <ApprovalFormFields
            recordId={selectedRecord.id}
            approvalChannel="combined"
            isCombinedApproval
            showWorkflowImageSelector={false}
            allFieldNames={postKeyFeaturesSharedFieldNames}
            writableFieldNames={writableFieldNames}
            readOnlyFieldNames={[]}
            requiredFieldNames={combinedRequiredFieldNames}
            shopifyRequiredFieldNames={shopifyRequiredFieldNames}
            ebayRequiredFieldNames={ebayRequiredFieldNames}
            approvedFieldName={approvedFieldName}
            formValues={formValues}
            fieldKinds={sharedFieldKinds}
            listingFormatOptions={listingFormatOptions}
            listingDurationOptions={listingDurationOptions}
            saving={saving}
            setFormValue={setFormValue}
            setDerivedFormValue={setDerivedFormValue}
            suppressImageScalarFields
            originalFieldValues={originalFieldValues}
          />
        )}

        {sharedQuantityFieldName && (
          <details className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-[var(--ink)]">
              Advanced Shared Fields
            </summary>
            <div className="border-t border-[var(--line)] px-4 py-4">
              <ApprovalFormFields
                recordId={selectedRecord.id}
                approvalChannel="combined"
                isCombinedApproval
                showWorkflowImageSelector={false}
                allFieldNames={[sharedQuantityFieldName]}
                writableFieldNames={writableFieldNames}
                readOnlyFieldNames={[]}
                requiredFieldNames={combinedRequiredFieldNames}
                shopifyRequiredFieldNames={shopifyRequiredFieldNames}
                ebayRequiredFieldNames={ebayRequiredFieldNames}
                approvedFieldName={approvedFieldName}
                formValues={formValues}
                fieldKinds={sharedFieldKinds}
                listingFormatOptions={listingFormatOptions}
                listingDurationOptions={listingDurationOptions}
                saving={saving}
                setFormValue={setFormValue}
                setDerivedFormValue={setDerivedFormValue}
                suppressImageScalarFields
                originalFieldValues={originalFieldValues}
              />
            </div>
          </details>
        )}
      </div>
    </AppPageSectionSurface>
  );
}
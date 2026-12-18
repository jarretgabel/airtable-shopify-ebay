import { useEffect, useState, type ReactNode } from 'react';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import { BackToolbarButton } from '@/components/app/BackToolbarButton';
import { ErrorSurface, LoadingSurface } from '@/components/app/StateSurfaces';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { WorkflowFormSnapshotSection } from '@/components/tabs/WorkflowFormSnapshotSection';
import {
  tabFormControlClass,
  tabFormDateButtonClass,
  tabFormHelpClass,
  tabFormLabelClass,
  uploadProgressBannerClass,
} from '@/components/tabs/uiClasses';
import { useConfirmationDialog } from '@/hooks/useConfirmationDialog';
import { useWorkflowStatusMove } from '@/hooks/useWorkflowStatusMove';
import { WorkflowStatusSelect } from '@/components/tabs/WorkflowStatusSelect';
import type { UsedGearWorkflowStatus } from '@/services/usedGearWorkflow';
import { ComponentTypeSearchField } from '@/components/tabs/component-type-search-field';
import { DatePickerField } from '@/components/tabs/date-picker-field';
import { FormImageUploadEditor } from '@/components/tabs/FormImageUploadEditor';
import { WorkflowReferenceImagesPanel } from '@/components/tabs/WorkflowReferenceImagesPanel';
import { WorkflowImageMetadataEditor } from '@/components/tabs/WorkflowImageMetadataEditor';
import { AudiogonRatingSelect } from '@/components/tabs/AudiogonRatingSelect';
import { AUDIOGON_RATING_REQUIRED_TO_FINISH_TESTING, SELLER_AUDIOGON_RATING_LABEL } from '@contracts/audiogonRating';
import { getTestingCompleteBlocker } from '@/services/usedGearWorkflowStatusMove';
import type { FormImageProcessingSummary } from '@/components/tabs/FormImageUploadEditor';
import type { FormImageUploadAsset } from '@/services/formImageUploads';
import { validateTestingForm } from '@/components/tabs/testing/testingFormValidation';
import { isImageRoleComplete } from '@/services/imageNamingFormatter';
import { filterWorkflowImageMetadataByStage, replaceWorkflowImageMetadataStage } from '@/services/workflowImageMetadata';
import {
  createTestingFormDefaults,
  testingFormFields,
  type TestingFormFieldDefinition,
  type TestingFormValues,
  type TestingFormOptionFieldName,
} from '@/components/tabs/testing/testingFormSchema';
import {
  loadTestingFormOptionSets,
  loadTestingFormValues,
  submitTestingForm,
  type TestingFormCustomerReference,
  type TestingFormImageUploadProgress,
  type TestingFormRecordSource,
  type TestingFormStageContext,
  type TestingFormSubmitResult,
} from '@/services/testingForm';
import type { WorkflowImageMetadataRecord } from '@/services/workflowImageMetadata';

const EMPTY_CUSTOMER_REFERENCE: TestingFormCustomerReference = {
  cosmeticNotes: '',
  functionalNotes: '',
  inclusionNotes: '',
};

const EMPTY_STAGE_CONTEXT: TestingFormStageContext = {
  existingAttachments: [],
  referenceAttachments: [],
  imageMetadata: [],
};

const EMPTY_IMAGE_PROCESSING_SUMMARY: FormImageProcessingSummary = {
  total: 0,
  processed: 0,
  processing: 0,
  failed: 0,
};

type TestingOptionSets = Record<TestingFormOptionFieldName, string[]>;

const FIELD_CLASS = tabFormControlClass;
const LABEL_CLASS = tabFormLabelClass;
const HELP_CLASS = tabFormHelpClass;
const DATE_BUTTON_CLASS = tabFormDateButtonClass;

const EDITABLE_TESTING_FIELD_NAMES: Array<keyof TestingFormValues> = [
  'serialNumber',
  'voltage',
  'audiogonRating',
  'cosmeticConditionNotes',
  'originalBox',
  'manual',
  'remote',
  'powerCable',
  'additionalItems',
  'shippingWeight',
  'shippingDims',
  'imageFiles',
  'testingNotes',
  'testingTimeMinutes',
  'serviceNotes',
  'serviceTimeMinutes',
  'testingDate',
];

function getFieldLayoutClass(definition: TestingFormFieldDefinition): string {
  if (definition.name === 'testingDate') {
    return 'lg:col-start-1';
  }

  if (definition.type === 'textarea' || definition.type === 'file') {
    return 'lg:col-span-2';
  }

  return '';
}

function FieldShell({ definition, children }: { definition: TestingFormFieldDefinition; children: ReactNode }) {
  return (
    <label className="block">
      <span className={LABEL_CLASS}>
        {definition.label}
        {definition.required ? <span className="text-[var(--chip-danger-ink)]"> *</span> : null}
      </span>
      {definition.description ? <p className={HELP_CLASS}>{definition.description}</p> : null}
      {children}
    </label>
  );
}

interface TestingFormTabProps {
  recordId?: string | null;
  onBackToDirectory?: () => void;
  eyebrow?: string;
}

export function TestingFormTab({ recordId, onBackToDirectory, eyebrow = 'Forms' }: TestingFormTabProps) {
  const [formValues, setFormValues] = useState<TestingFormValues>(() => createTestingFormDefaults());
  const [itemTitle, setItemTitle] = useState('');
  const [recordSource, setRecordSource] = useState<TestingFormRecordSource>('inventory-directory');
  const [workflowStatus, setWorkflowStatus] = useState<UsedGearWorkflowStatus | null>(null);
  const [customerReference, setCustomerReference] = useState<TestingFormCustomerReference>(EMPTY_CUSTOMER_REFERENCE);
  const [stageContext, setStageContext] = useState<TestingFormStageContext>(EMPTY_STAGE_CONTEXT);
  const [imageMetadata, setImageMetadata] = useState<WorkflowImageMetadataRecord[]>([]);
  const [originalAudiogonRating, setOriginalAudiogonRating] = useState('');
  const [imageUploadAssets, setImageUploadAssets] = useState<FormImageUploadAsset[]>([]);
  const [optionSets, setOptionSets] = useState<TestingOptionSets | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<TestingFormSubmitResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [imagesProcessing, setImagesProcessing] = useState(false);
  const [imageProcessingSummary, setImageProcessingSummary] = useState<FormImageProcessingSummary>(EMPTY_IMAGE_PROCESSING_SUMMARY);
  const [imageUploadProgress, setImageUploadProgress] = useState<TestingFormImageUploadProgress | null>(null);
  const [uploadEditorResetKey, setUploadEditorResetKey] = useState(0);
  const { requestConfirmation, confirmationModal } = useConfirmationDialog();

  useEffect(() => {
    let cancelled = false;

    const loadOptions = async () => {
      setLoadingOptions(true);
      setOptionsError(null);
      try {
        const [nextOptionSets, nextFormValues] = await Promise.all([
          loadTestingFormOptionSets(),
          recordId
            ? loadTestingFormValues(recordId)
            : Promise.resolve({
                source: 'inventory-directory' as const,
                itemTitle: '',
                values: createTestingFormDefaults(),
                customerReference: EMPTY_CUSTOMER_REFERENCE,
                stageContext: EMPTY_STAGE_CONTEXT,
                workflowStatus: null,
              }),
        ]);
        if (!cancelled) {
          setOptionSets(nextOptionSets);
          setItemTitle(nextFormValues.itemTitle);
          setRecordSource(nextFormValues.source);
          setWorkflowStatus(nextFormValues.workflowStatus);
          setCustomerReference(nextFormValues.customerReference);
          setStageContext(nextFormValues.stageContext);
          setImageMetadata(nextFormValues.stageContext.imageMetadata);
          setImageUploadAssets([]);
          setImageProcessingSummary(EMPTY_IMAGE_PROCESSING_SUMMARY);
          setImageUploadProgress(null);
          setFormValues(nextFormValues.values);
          setOriginalAudiogonRating(nextFormValues.values.audiogonRating);
          setUploadEditorResetKey((current) => current + 1);
        }
      } catch (error) {
        if (!cancelled) {
          setOptionsError(error instanceof Error ? error.message : 'Unable to load form options.');
        }
      } finally {
        if (!cancelled) {
          setLoadingOptions(false);
        }
      }
    };

    void loadOptions();

    return () => {
      cancelled = true;
    };
  }, [recordId]);

  const setFieldValue = <K extends keyof TestingFormValues>(fieldName: K, value: TestingFormValues[K]) => {
    setFormValues((current) => ({ ...current, [fieldName]: value }));
    const isEmptyImageReset = fieldName === 'imageFiles'
      && Array.isArray(value)
      && value.length === 0
      && formValues.imageFiles.length === 0;
    if (!isEmptyImageReset) {
      setSubmitSuccess(null);
      setSubmitError(null);
    }
  };

  /** Saves the form, moving the item to `nextStatus` in the same save when given. Resolves true on success. */
  const submitTesting = async (nextStatus?: UsedGearWorkflowStatus): Promise<boolean> => {
    setSubmitError(null);
    setSubmitSuccess(null);

    if (imagesProcessing) {
      setSubmitError('Wait for image processing to finish before saving Testing.');
      return false;
    }

    const missingImageRole = imageUploadAssets.some((asset) => !isImageRoleComplete(asset.imageRole, asset.customImageRole));
    if (missingImageRole) {
      setSubmitError('Select an image role for every uploaded testing image before saving.');
      return false;
    }

    setSubmitting(true);
    setImageUploadProgress(null);
    try {
      const result = await submitTestingForm(formValues, recordId, {
        recordSource,
        originalAudiogonRating,
        imageMetadata,
        originalImageMetadata: stageContext.imageMetadata,
        imageUploadAssets,
        workflowStatus: nextStatus,
        onImageUploadProgress: setImageUploadProgress,
      });
      setSubmitSuccess(result);
      if (nextStatus) setWorkflowStatus(nextStatus);
      setOriginalAudiogonRating(formValues.audiogonRating);
      setStageContext((current) => ({ ...current, imageMetadata }));
      if (result.action === 'updated') {
        if (recordId) {
          try {
            const refreshed = await loadTestingFormValues(recordId);
            setStageContext(refreshed.stageContext);
            setImageMetadata(refreshed.stageContext.imageMetadata);
          } catch {
            // keep the locally merged metadata if the refresh fails
          }
        }
        const nextValues = { ...formValues, imageFiles: [] };
        setFormValues(nextValues);
        setImageUploadAssets([]);
        setUploadEditorResetKey((current) => current + 1);
      } else {
        const nextValues = createTestingFormDefaults();
        setFormValues(nextValues);
        setImageMetadata([]);
        setImageUploadAssets([]);
        setUploadEditorResetKey((current) => current + 1);
      }
      return true;
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Unable to submit the Testing form.');
      return false;
    } finally {
      setSubmitting(false);
      setImageUploadProgress(null);
    }
  };

  const statusMove = useWorkflowStatusMove({
    recordId,
    currentStatus: workflowStatus,
    requestConfirmation,
    getForwardWarnings: () => {
      const issue = validateTestingForm(formValues);
      return issue ? [issue] : [];
    },
    getBlocker: (to) => getTestingCompleteBlocker(workflowStatus, to, formValues.audiogonRating),
    onBlocked: (message) => {
      setSubmitSuccess(null);
      setSubmitError(message);
    },
    saveWithStatus: submitTesting,
  });
  const showStatusSelect = Boolean(recordId) && recordSource === 'used-gear-workflow';

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitTesting();
  };

  const renderField = (definition: TestingFormFieldDefinition) => {
    const value = formValues[definition.name];

    if (definition.type === 'textarea') {
      return (
        <textarea
          className={`${FIELD_CLASS} block`}
          rows={definition.rows ?? 4}
          value={value as string}
          placeholder={definition.placeholder}
          onChange={(event) => setFieldValue(definition.name, event.currentTarget.value as TestingFormValues[typeof definition.name])}
        />
      );
    }

    if (definition.type === 'file') {
      return (
        <FormImageUploadEditor
          title={definition.label}
          required={definition.required}
          description={definition.description}
          disabled={submitting}
          namingContext={{
            brand: formValues.make,
            model: formValues.model,
            productType: formValues.componentType,
            companyName: 'Resolution AV',
          }}
          requireImageRole
          resetKey={uploadEditorResetKey}
          onFilesChange={(files) => setFieldValue(definition.name, files as TestingFormValues[typeof definition.name])}
          onUploadAssetsChange={setImageUploadAssets}
          onProcessingStateChange={setImagesProcessing}
          onProcessingSummaryChange={setImageProcessingSummary}
          afterUploadContent={stageImageMetadata.length > 0 ? (
            <WorkflowImageMetadataEditor
              namingContext={{ brand: formValues.make, model: formValues.model, productType: formValues.componentType, companyName: 'Resolution AV' }}
              metadata={stageImageMetadata}
              recordSource={recordSource === 'used-gear-workflow' ? recordSource : undefined}
              recordId={recordId ?? undefined}
              onChange={(nextMetadata) => setImageMetadata((current) => replaceWorkflowImageMetadataStage(current, 'testing', nextMetadata))}
              allowReorder
              allowRemove
              disabled={submitting}
              title="Testing Images"
              description="Manage saved testing-stage image alt text, ordering, and listing defaults here."
              emptyMessage=""
              className="border-0 bg-transparent p-0"
            />
          ) : null}
        />
      );
    }

    if (definition.name === 'audiogonRating') {
      return (
        <>
          <AudiogonRatingSelect
            className={FIELD_CLASS}
            value={formValues.audiogonRating}
            options={optionSets?.['Audiogon Rating'] ?? []}
            onChange={(nextValue) => setFieldValue('audiogonRating', nextValue)}
            disabled={submitting}
          />
          <p className={HELP_CLASS}>
            {SELLER_AUDIOGON_RATING_LABEL}: {customerReference.cosmeticNotes.trim() || 'None provided'}
          </p>
        </>
      );
    }

    if (definition.type === 'select') {
      const options = definition.optionFieldName && optionSets ? optionSets[definition.optionFieldName] : [];
      return (
        <select
          className={FIELD_CLASS}
          value={value as string}
          onChange={(event) => setFieldValue(definition.name, event.currentTarget.value as TestingFormValues[typeof definition.name])}
        >
          <option value="">Select an option</option>
          {options.map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
      );
    }

    if (definition.type === 'searchable-select') {
      const options = definition.optionFieldName && optionSets ? optionSets[definition.optionFieldName] : [];
      const datalistId = `testing-form-${definition.name}-options`;
      return (
        <ComponentTypeSearchField
          className={FIELD_CLASS}
          helpClassName={HELP_CLASS}
          listId={datalistId}
          options={options}
          value={value as string}
          onValueChange={(nextValue) => setFieldValue(definition.name, nextValue as TestingFormValues[typeof definition.name])}
        />
      );
    }

    if (definition.type === 'date') {
      return (
        <DatePickerField
          containerClassName="flex gap-2"
          inputClassName={`${FIELD_CLASS} mt-2 flex-1`}
          buttonClassName={DATE_BUTTON_CLASS}
          value={value as string}
          pickerLabel={definition.label}
          onValueChange={(nextValue) => setFieldValue(definition.name, nextValue as TestingFormValues[typeof definition.name])}
        />
      );
    }

    const inputType = definition.type === 'currency' ? 'number' : definition.type;
    return (
      <input
        className={FIELD_CLASS}
        type={inputType}
        step={definition.type === 'currency' ? '0.01' : definition.type === 'number' ? '1' : undefined}
        value={value as string}
        placeholder={definition.placeholder}
        onChange={(event) => setFieldValue(definition.name, event.currentTarget.value as TestingFormValues[typeof definition.name])}
      />
    );
  };

  if (loadingOptions) {
    return <LoadingSurface message="Loading Testing form configuration..." />;
  }

  if (optionsError || !optionSets) {
    return <ErrorSurface title="Unable to load Testing form" message={optionsError ?? 'The Testing form configuration is unavailable.'} />;
  }

  const stageImageMetadata = filterWorkflowImageMetadataByStage(imageMetadata, 'testing');
  const editableFields = testingFormFields.filter((field) => EDITABLE_TESTING_FIELD_NAMES.includes(field.name));

  return (
    <AppPageLayout>
      <div className="flex flex-col gap-6">
        <WorkflowPageHeader
          eyebrow={eyebrow}
          title={itemTitle || formValues.sku.trim() || 'Testing'}
          actions={onBackToDirectory ? (
            <BackToolbarButton label="Back to Testing" onClick={onBackToDirectory} />
          ) : undefined}
        />

        {imagesProcessing ? (
          <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-4 py-3 text-sm text-[var(--chip-warning-ink)]">
            Preparing images: {imageProcessingSummary.processed} of {imageProcessingSummary.total} ready.
            {imageProcessingSummary.processing > 0 ? ` ${imageProcessingSummary.processing} still processing.` : ''}
            {imageProcessingSummary.failed > 0 ? ` ${imageProcessingSummary.failed} need attention before submit.` : ''}
          </div>
        ) : null}

        {submitting && imageUploadProgress && imageUploadProgress.total > 0 ? (
          <div className={uploadProgressBannerClass}>
            {imageUploadProgress.phase === 'finalizing'
              ? `Finalizing saved image metadata for ${imageUploadProgress.total} ${imageUploadProgress.total === 1 ? 'image' : 'images'}.`
              : `Uploading images: ${imageUploadProgress.completed} of ${imageUploadProgress.total} complete.${imageUploadProgress.currentFilename ? ` Current file: ${imageUploadProgress.currentFilename}.` : ''}`}
          </div>
        ) : null}

        <WorkflowFormSnapshotSection
          values={{
            cost: formValues.cost,
            sku: formValues.sku,
            make: formValues.make,
            model: formValues.model,
            componentType: formValues.componentType,
            originalBox: formValues.originalBox,
            manual: formValues.manual,
            remote: formValues.remote,
            powerCable: formValues.powerCable,
            additionalItems: formValues.additionalItems,
            audiogonRating: formValues.audiogonRating,
          }}
          omittedFieldKeys={['audiogonRating']}
          customerCosmeticNotes={customerReference.cosmeticNotes}
          inventoryNotes={formValues.inventoryNotes}
        >
          <WorkflowReferenceImagesPanel
            title="Intake Images"
            description="These intake-stage images are available for reference while you test the current stage. They do not become part of the active testing upload set unless you upload them here again."
            images={stageContext.referenceAttachments}
            recordSource="used-gear-workflow"
            recordId={recordId ?? undefined}
          />
        </WorkflowFormSnapshotSection>

        <form noValidate className="space-y-5" onSubmit={handleSubmit}>
          <AppSectionTitle title="Testing Details" titleClassName="text-lg" />
          <div className="grid gap-5 lg:grid-cols-2">
            {editableFields.map((field) => (
              <div key={field.airtableFieldName} className={getFieldLayoutClass(field)}>
                {field.type === 'file'
                  ? renderField(field)
                  : <FieldShell definition={field}>{renderField(field)}</FieldShell>}
              </div>
            ))}
          </div>

          {submitError ? (
            <section
              className="rounded-lg border border-rose-400/35 bg-rose-500/10 px-3 py-2"
              role="alert"
              aria-live="assertive"
            >
              <p className="m-0 text-sm font-semibold text-[var(--chip-danger-ink)]">
                {submitError === AUDIOGON_RATING_REQUIRED_TO_FINISH_TESTING ? 'Testing not finished' : 'Testing save failed'}
              </p>
              <p className="m-0 mt-1 text-xs text-[var(--chip-danger-ink)]">{submitError}</p>
            </section>
          ) : null}

          {submitSuccess ? (
            <section
              className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3 py-2"
              role="status"
              aria-live="polite"
            >
              <p className="m-0 text-sm font-semibold text-[var(--chip-success-ink)]">
                {submitSuccess.action === 'updated' ? 'Testing changes saved' : 'Testing submission saved'}
              </p>
              <p className="m-0 mt-1 text-xs text-[var(--chip-success-ink)]">
                Testing details for <strong>{submitSuccess.sku}</strong> were saved.
              </p>
            </section>
          ) : null}

          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            {showStatusSelect ? (
              <WorkflowStatusSelect
                value={workflowStatus}
                options={statusMove.options}
                disabled={submitting || imagesProcessing}
                onChange={(status) => void statusMove.move(status)}
              />
            ) : <span />}
            <button
              type="submit"
              className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-ink)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={submitting || imagesProcessing}
            >
              {submitting ? (recordId ? 'Saving...' : 'Submitting...') : imagesProcessing ? 'Processing images...' : (recordId ? 'Save Testing' : 'Submit Testing')}
            </button>
          </div>
        </form>
        {confirmationModal}
      </div>
    </AppPageLayout>
  );
}
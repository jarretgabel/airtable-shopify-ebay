import { getShippingWeightInputError } from '@contracts/shippingWeightInput';
import {
  getConfiguredRecord,
  getConfiguredFieldMetadata,
  updateConfiguredRecord,
  uploadConfiguredAttachment,
} from '@/services/app-api/records';
import type { RecordsAttachmentUploadOptions } from '@/services/app-api/records';
import { logServiceError } from '@/services/logger';
import { createServiceError, type ServiceError } from '@/services/serviceErrors';
import { createTestingFormDefaults, type TestingFormOptionFieldName, type TestingFormValues } from '@/components/tabs/testing/testingFormSchema';
import { extractInventoryScalarValue } from '@/services/inventoryDirectory';
import { buildStorageLocationUpdate, STORAGE_LOCATION_FIELD_NAME } from '@/services/storageLocation';
import type { FormImageUploadAsset } from '@/services/formImageUploads';
import {
  getUsedGearWorkflowStatus,
  isAcceptedUsedGearWorkflowStatus,
  type UsedGearWorkflowStatus,
} from '@/services/usedGearWorkflow';
import { buildWorkflowStatusMoveFields } from '@/services/usedGearWorkflowStatusMove';
import type { ListingRecord } from '@/types/records';
import {
  filterWorkflowAttachmentsByStage,
  filterWorkflowImageMetadataByStage,
  mergeWorkflowImageMetadata,
  parseWorkflowImageMetadata,
  type WorkflowImageMetadataRecord,
} from '@/services/workflowImageMetadata';
import { renameImagesForChangedRoles } from '@/services/workflowImageRename';
import { mergeWorkflowImageStageEdits, WorkflowImageEditError } from '@/services/workflowImageStageEdits';
import { buildUsedGearItemTitle } from '../../aws/src/shared/contracts/usedGearItemTitle';
import { getUsedGearRecordItemTitle } from '@/services/usedGearItemTitle';
import { getAudiogonRatingOptions, getAudiogonRatingUpdate } from '@contracts/audiogonRating';

const INVENTORY_IMAGE_ATTACHMENT_FIELD_ID = 'fldMXp0EaUHGglU8M';
const WORKFLOW_IMAGE_ATTACHMENT_FIELD_ID = 'fld1zIzmZEciQECah';
const WORKFLOW_IMAGE_METADATA_FIELD_NAME = 'Workflow Image Metadata JSON';
const WORKFLOW_IMAGE_ATTACHMENT_FIELD_NAME = 'Images';
const DEFAULT_STATUS = 'Tested';
const TESTING_COSMETIC_NOTES_FIELD_NAME = 'Testing Cosmetic Notes';
const OPTION_FIELD_NAMES = [
  'Status',
  'Component Type',
  'Audiogon Rating',
  'Original Box',
  'Manual',
  'Remote',
  'Power Cable',
  'Shipping Method',
] as const satisfies readonly TestingFormOptionFieldName[];

type TestingOptionSet = Record<TestingFormOptionFieldName, string[]>;

export type TestingFormRecordSource = 'inventory-directory' | 'used-gear-workflow';

export interface TestingFormCustomerReference {
  cosmeticNotes: string;
  functionalNotes: string;
  inclusionNotes: string;
}

export interface TestingFormContextAttachment {
  id?: string;
  url?: string;
  filename: string;
}

export interface TestingFormStageContext {
  existingAttachments: TestingFormContextAttachment[];
  referenceAttachments: TestingFormContextAttachment[];
  imageMetadata: WorkflowImageMetadataRecord[];
}

export interface TestingFormLoadResult {
  source: TestingFormRecordSource;
  itemTitle: string;
  values: TestingFormValues;
  customerReference: TestingFormCustomerReference;
  stageContext: TestingFormStageContext;
  /** Current Workflow Status for workflow records; null for inventory records. */
  workflowStatus: UsedGearWorkflowStatus | null;
}

export interface TestingFormSubmitResult {
  recordId: string;
  sku: string;
  action: 'created' | 'updated';
}

export interface TestingFormImageUploadProgress {
  total: number;
  completed: number;
  currentFilename: string;
  phase: 'uploading' | 'finalizing';
}

function getImageAttachmentFieldId(recordSource: TestingFormRecordSource): string {
  return recordSource === 'used-gear-workflow'
    ? WORKFLOW_IMAGE_ATTACHMENT_FIELD_ID
    : INVENTORY_IMAGE_ATTACHMENT_FIELD_ID;
}

function buildContextAttachmentsFromStageMetadata(
  records: WorkflowImageMetadataRecord[],
  stage: 'intake' | 'testing' | 'photos',
): TestingFormContextAttachment[] {
  return filterWorkflowImageMetadataByStage(records, stage).map((record) => ({
    id: record.attachmentId,
    url: record.url,
    filename: record.filename,
  }));
}

// The archive renames files (for example `testing--name.jpg`), so match the upload by position, not by its original name.
function withArchivedAsset(
  assets: Map<string, FormImageUploadAsset>,
  archivedFilename: string,
  asset: FormImageUploadAsset | undefined,
): Map<string, FormImageUploadAsset> {
  if (!asset) return assets;
  return new Map(assets).set(archivedFilename.toLowerCase(), asset);
}

function appendArchivedStageMetadata(
  records: WorkflowImageMetadataRecord[],
  archivedFiles: Array<{ id: string; url: string; filename: string }>,
  assetMetadataByFilename: Map<string, FormImageUploadAsset>,
): WorkflowImageMetadataRecord[] {
  const currentStageRecords = filterWorkflowImageMetadataByStage(records, 'testing');
  const existingUrls = new Set(currentStageRecords.map((record) => record.url.trim().toLowerCase()));
  const lastOrder = records.reduce((maximum, record) => Math.max(maximum, record.sortOrder), 0);
  const nowIso = new Date().toISOString();
  const additions = archivedFiles
    .filter((file) => {
      const key = file.url.trim().toLowerCase();
      return Boolean(key) && !existingUrls.has(key);
    })
    .map((file, index) => {
      const metadata = assetMetadataByFilename.get(file.filename.toLowerCase());
      const normalizedCustomRole = metadata?.customImageRole?.trim();
      return {
        attachmentId: file.id,
        url: file.url,
        filename: file.filename,
        alt: metadata?.altText?.trim() || '',
        imageRole: metadata?.imageRole,
        customImageRole: metadata?.imageRole === 'custom' && normalizedCustomRole ? normalizedCustomRole : undefined,
        sortOrder: lastOrder + index + 1,
        sourceStage: 'testing',
        includedInListing: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      } satisfies WorkflowImageMetadataRecord;
    });

  return [...records, ...additions];
}

interface TestingFormSubmitOptions {
  originalAudiogonRating?: string;
  recordSource?: TestingFormRecordSource;
  imageMetadata?: WorkflowImageMetadataRecord[];
  originalImageMetadata?: WorkflowImageMetadataRecord[];
  imageUploadAssets?: FormImageUploadAsset[];
  /** Moves a workflow record to this status in the same save (the server stamps the stage being left). */
  workflowStatus?: UsedGearWorkflowStatus;
  onImageUploadProgress?: (progress: TestingFormImageUploadProgress) => void;
}

function dedupeOptions(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function trimToUndefined(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function dateOrUndefined(value: unknown): string {
  const normalizedValue = extractInventoryScalarValue(value);
  return normalizedValue ? normalizedValue.slice(0, 10) : '';
}

function formatDurationMinutes(value: unknown): string {
  if (value == null || value === '') return '';
  const numericValue = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numericValue)) return extractInventoryScalarValue(value);
  return String(numericValue / 60);
}

function arrayOrUndefined(value: string): string[] | undefined {
  const trimmed = trimToUndefined(value);
  return trimmed ? [trimmed] : undefined;
}

function compactFields(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => {
      if (value === undefined || value === null) return false;
      if (Array.isArray(value)) return value.length > 0;
      return true;
    }),
  );
}

function assertApprovedTestingWorkflowRecord(record: ListingRecord): void {
  const workflowStatus = getUsedGearWorkflowStatus(record.fields);

  if (!workflowStatus || !isAcceptedUsedGearWorkflowStatus(workflowStatus)) {
    throw new Error('Testing is available only for workflow items that have already been approved for intake.');
  }
}

async function syncWorkflowImageMetadataForRecord(params: {
  recordSource: TestingFormRecordSource;
  recordId: string;
  existingMetadata: WorkflowImageMetadataRecord[];
  nextMetadata: WorkflowImageMetadataRecord[];
}): Promise<void> {
  const latestRecord = await getConfiguredRecord(params.recordSource, params.recordId);
  const metadataJson = mergeWorkflowImageStageEdits(
    latestRecord.fields[WORKFLOW_IMAGE_METADATA_FIELD_NAME], params.nextMetadata, 'testing', params.existingMetadata,
  );
  if (metadataJson === undefined) return;
  await updateConfiguredRecord(params.recordSource, params.recordId, {
    [WORKFLOW_IMAGE_METADATA_FIELD_NAME]: metadataJson,
  }, { typecast: true });
}

async function loadConfiguredTestingRecord(recordId: string): Promise<{ source: TestingFormRecordSource; record: ListingRecord }> {
  const workflowRecord = await getConfiguredRecord('used-gear-workflow', recordId);
  assertApprovedTestingWorkflowRecord(workflowRecord);
  return { source: 'used-gear-workflow', record: workflowRecord };
}

function extractAttachments(value: unknown): TestingFormContextAttachment[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') {
      return [];
    }

    const attachment = entry as { id?: unknown; url?: unknown; filename?: unknown; name?: unknown };
    const filename = typeof attachment.filename === 'string'
      ? attachment.filename
      : typeof attachment.name === 'string'
        ? attachment.name
        : '';

    if (!filename) {
      return [];
    }

    return [{
      id: typeof attachment.id === 'string' ? attachment.id : undefined,
      url: typeof attachment.url === 'string' ? attachment.url : undefined,
      filename,
    }];
  });
}

function buildStageContext(record: ListingRecord): TestingFormStageContext {
  const attachments = Array.isArray(record.fields[WORKFLOW_IMAGE_ATTACHMENT_FIELD_NAME])
    ? record.fields[WORKFLOW_IMAGE_ATTACHMENT_FIELD_NAME] as Array<Record<string, unknown>>
    : [];
  const allAttachments = extractAttachments(record.fields[WORKFLOW_IMAGE_ATTACHMENT_FIELD_NAME]);
  const parsedImageMetadata = parseWorkflowImageMetadata(record.fields[WORKFLOW_IMAGE_METADATA_FIELD_NAME]);
  const attachmentsForMetadataMerge = parsedImageMetadata.length > 0
    ? filterWorkflowAttachmentsByStage(allAttachments, parsedImageMetadata, 'testing').map((attachment) => ({
        id: attachment.id,
        url: attachment.url,
        filename: attachment.filename,
      }))
    : attachments;
  const mergedTestingMetadata = parsedImageMetadata.length > 0 && attachments.length > 0
    ? mergeWorkflowImageMetadata({
        attachments: attachmentsForMetadataMerge,
        existingMetadata: filterWorkflowImageMetadataByStage(parsedImageMetadata, 'testing'),
        sourceStage: 'testing',
        nowIso: new Date().toISOString(),
      })
    : filterWorkflowImageMetadataByStage(parsedImageMetadata, 'testing');
  const mergedTestingAttachmentIds = new Set(
    mergedTestingMetadata
      .map((record) => record.attachmentId?.trim().toLowerCase())
      .filter((id): id is string => Boolean(id)),
  );
  const mergedTestingUrls = new Set(mergedTestingMetadata.map((record) => record.url.trim().toLowerCase()));
  const unrepresentedTestingMetadata = filterWorkflowImageMetadataByStage(parsedImageMetadata, 'testing')
    .filter((record) => {
      const attachmentId = record.attachmentId?.trim().toLowerCase();
      const url = record.url.trim().toLowerCase();
      return !(attachmentId && mergedTestingAttachmentIds.has(attachmentId)) && !mergedTestingUrls.has(url);
    });
  const imageMetadata = [
    ...parsedImageMetadata.filter((record) => record.sourceStage !== 'testing'),
    ...mergedTestingMetadata,
    ...unrepresentedTestingMetadata,
  ];
  const existingAttachments = imageMetadata.length > 0
    ? filterWorkflowAttachmentsByStage(
      allAttachments,
      imageMetadata,
      'testing',
    )
    : [];

  return {
    existingAttachments: existingAttachments.length > 0 ? existingAttachments : buildContextAttachmentsFromStageMetadata(imageMetadata, 'testing'),
    referenceAttachments: buildContextAttachmentsFromStageMetadata(imageMetadata, 'intake'),
    imageMetadata,
  };
}

function buildCustomerReference(record: ListingRecord): TestingFormCustomerReference {
  return {
    cosmeticNotes: extractInventoryScalarValue(record.fields['Customer Cosmetic Notes']),
    functionalNotes: extractInventoryScalarValue(record.fields['Customer Functional Notes']),
    inclusionNotes: extractInventoryScalarValue(record.fields['Customer Inclusion Notes']),
  };
}

export async function loadTestingFormValues(recordId: string): Promise<TestingFormLoadResult> {
  try {
    const { source, record } = await loadConfiguredTestingRecord(recordId);
    const defaults = createTestingFormDefaults();

    return {
      source,
      itemTitle: getUsedGearRecordItemTitle(record.fields, record.id),
      workflowStatus: source === 'used-gear-workflow' ? getUsedGearWorkflowStatus(record.fields) : null,
      customerReference: buildCustomerReference(record),
      stageContext: buildStageContext(record),
      values: {
        ...defaults,
        sku: extractInventoryScalarValue(record.fields.SKU),
        arrivalDate: dateOrUndefined(record.fields['Arrival Date']),
        acquiredFrom: extractInventoryScalarValue(record.fields['Acquired From']),
        make: extractInventoryScalarValue(record.fields.Make),
        model: extractInventoryScalarValue(record.fields.Model),
        componentType: extractInventoryScalarValue(record.fields['Component Type']),
        cost: extractInventoryScalarValue(record.fields.Cost),
        inventoryNotes: extractInventoryScalarValue(record.fields['Inventory Notes']),
        serialNumber: extractInventoryScalarValue(record.fields['Serial Number']),
        voltage: extractInventoryScalarValue(record.fields.Voltage),
        audiogonRating: extractInventoryScalarValue(record.fields['Audiogon Rating']),
        cosmeticConditionNotes: extractInventoryScalarValue(record.fields[TESTING_COSMETIC_NOTES_FIELD_NAME]),
        originalBox: extractInventoryScalarValue(record.fields['Original Box']),
        manual: extractInventoryScalarValue(record.fields.Manual),
        remote: extractInventoryScalarValue(record.fields.Remote),
        powerCable: extractInventoryScalarValue(record.fields['Power Cable']),
        additionalItems: extractInventoryScalarValue(record.fields['Additional Items']),
        storageLocation: extractInventoryScalarValue(record.fields[STORAGE_LOCATION_FIELD_NAME]),
        shippingWeight: extractInventoryScalarValue(record.fields['Shipping Weight'] ?? record.fields.Weight),
        shippingDims: extractInventoryScalarValue(record.fields['Shipping Dims']),
        shippingMethod: extractInventoryScalarValue(record.fields['Shipping Method']),
        imageFiles: [],
        testingNotes: extractInventoryScalarValue(record.fields['Testing Notes']),
        testingTimeMinutes: formatDurationMinutes(record.fields['Testing Time']),
        serviceNotes: extractInventoryScalarValue(record.fields['Service Notes']),
        serviceTimeMinutes: formatDurationMinutes(record.fields['Service Time']),
        testingDate: dateOrUndefined(record.fields.Tested),
        status: extractInventoryScalarValue(record.fields.Status),
      },
    };
  } catch (error) {
    logServiceError('testingForm', `Error loading Testing form values for ${recordId}`, error);
    const serviceError = createServiceError({
      service: 'testingForm',
      code: 'TESTING_FORM_LOAD_FAILED',
      userMessage: 'Unable to load the selected inventory record into Testing.',
      retryable: true,
      cause: error,
    });
    const typedError = new Error(serviceError.userMessage) as Error & { serviceError?: ServiceError };
    typedError.serviceError = serviceError;
    throw typedError;
  }
}

export async function loadTestingFormOptionSets(): Promise<TestingOptionSet> {
  try {
    const fields = await getConfiguredFieldMetadata('inventory-directory');

    return OPTION_FIELD_NAMES.reduce<TestingOptionSet>((acc, fieldName) => {
      const field = fields.find((entry) => entry.name === fieldName);
      const choices = dedupeOptions((field?.options?.choices ?? []).map((choice) => choice.name));
      acc[fieldName] = fieldName === 'Audiogon Rating' ? getAudiogonRatingOptions(choices) : choices;
      return acc;
    }, {
      Status: [],
      'Component Type': [],
      'Audiogon Rating': [],
      'Original Box': [],
      Manual: [],
      Remote: [],
      'Power Cable': [],
      'Shipping Method': [],
    });
  } catch (error) {
    logServiceError('testingForm', 'Error loading Testing form option sets', error);
    const serviceError = createServiceError({
      service: 'testingForm',
      code: 'TESTING_FORM_OPTIONS_FAILED',
      userMessage: 'Unable to load the Testing form options.',
      retryable: true,
      cause: error,
    });
    const typedError = new Error(serviceError.userMessage) as Error & { serviceError?: ServiceError };
    typedError.serviceError = serviceError;
    throw typedError;
  }
}

export async function submitTestingForm(
  values: TestingFormValues,
  recordId?: string | null,
  options: TestingFormSubmitOptions = {},
): Promise<TestingFormSubmitResult> {
  const weightError = getShippingWeightInputError(values.shippingWeight);
  if (weightError) throw new Error(weightError);

  const recordSource = options.recordSource ?? 'inventory-directory';
  const testedAt = new Date().toISOString();
  const statusValue = DEFAULT_STATUS;

  try {
    if (!recordId || recordSource !== 'used-gear-workflow') {
      throw new Error('Testing forms require an approved workflow item and cannot be opened as a blank or inventory-only form.');
    }

    const workflowRecord = await getConfiguredRecord('used-gear-workflow', recordId);
    assertApprovedTestingWorkflowRecord(workflowRecord);
    const roleRenamed = options.imageMetadata
      ? await renameImagesForChangedRoles({
          source: 'used-gear-workflow',
          recordId,
          stage: 'testing',
          rawMetadata: workflowRecord.fields[WORKFLOW_IMAGE_METADATA_FIELD_NAME],
          imageMetadata: options.imageMetadata,
          originalImageMetadata: options.originalImageMetadata,
          namingContext: { brand: values.make, model: values.model, productType: values.componentType, companyName: 'Resolution AV' },
        })
      : null;
    const imageMetadata = roleRenamed?.imageMetadata ?? options.imageMetadata;
    const originalImageMetadata = roleRenamed?.originalImageMetadata ?? options.originalImageMetadata;
    const rawImageMetadata = roleRenamed ? roleRenamed.rawMetadata : workflowRecord.fields[WORKFLOW_IMAGE_METADATA_FIELD_NAME];
    const costValue = trimToUndefined(values.cost);
    const testingTimeMinutes = trimToUndefined(values.testingTimeMinutes);
    const serviceTimeMinutes = trimToUndefined(values.serviceTimeMinutes);
    const existingItemTitle = extractInventoryScalarValue(workflowRecord.fields['Item Title']).trim();
    const baseFields = compactFields({
      SKU: trimToUndefined(values.sku),
      'Item Title': existingItemTitle || buildUsedGearItemTitle({
          make: values.make,
          model: values.model,
          componentType: values.componentType,
          serialNumber: values.serialNumber,
          jotFormSubmissionId: extractInventoryScalarValue(workflowRecord.fields['JotForm Submission ID']),
          pickUpId: extractInventoryScalarValue(workflowRecord.fields['Pick Up ID']),
          recordId,
        }),
      'Arrival Date': trimToUndefined(values.arrivalDate),
      'Acquired From': trimToUndefined(values.acquiredFrom),
      Make: trimToUndefined(values.make),
      Model: trimToUndefined(values.model),
      'Component Type': arrayOrUndefined(values.componentType),
      Cost: costValue ? Number.parseFloat(costValue) : undefined,
      'Inventory Notes': trimToUndefined(values.inventoryNotes),
      'Serial Number': trimToUndefined(values.serialNumber),
      Voltage: trimToUndefined(values.voltage),
      'Audiogon Rating': getAudiogonRatingUpdate(
        values.audiogonRating,
        options.originalAudiogonRating ?? extractInventoryScalarValue(workflowRecord.fields['Audiogon Rating']),
      ),
      [TESTING_COSMETIC_NOTES_FIELD_NAME]: trimToUndefined(values.cosmeticConditionNotes),
      'Original Box': arrayOrUndefined(values.originalBox),
      Manual: arrayOrUndefined(values.manual),
      Remote: arrayOrUndefined(values.remote),
      'Power Cable': arrayOrUndefined(values.powerCable),
      'Additional Items': trimToUndefined(values.additionalItems),
      'Shipping Weight': trimToUndefined(values.shippingWeight),
      'Shipping Dims': trimToUndefined(values.shippingDims),
      'Shipping Method': arrayOrUndefined(values.shippingMethod),
      'Testing Notes': trimToUndefined(values.testingNotes),
      'Testing Time': testingTimeMinutes ? Number.parseFloat(testingTimeMinutes) * 60 : undefined,
      'Service Notes': trimToUndefined(values.serviceNotes),
      'Service Time': serviceTimeMinutes ? Number.parseFloat(serviceTimeMinutes) * 60 : undefined,
      Tested: trimToUndefined(values.testingDate),
      Status: statusValue,
      [WORKFLOW_IMAGE_METADATA_FIELD_NAME]: imageMetadata
        ? mergeWorkflowImageStageEdits(rawImageMetadata, imageMetadata, 'testing', originalImageMetadata, { allowRemovals: true })
        : undefined,
      ...(recordSource === 'used-gear-workflow' && options.workflowStatus && options.workflowStatus !== getUsedGearWorkflowStatus(workflowRecord.fields)
        ? buildWorkflowStatusMoveFields(workflowRecord.fields, options.workflowStatus, testedAt)
        : {}),
    });

    // Storage Location is set after compactFields so an emptied input clears it.
    const updatedRecord = await updateConfiguredRecord(recordSource, recordId, { ...baseFields, ...buildStorageLocationUpdate(values.storageLocation) }, { typecast: true });
    const initialImageMetadata = imageMetadata ?? parseWorkflowImageMetadata(workflowRecord.fields[WORKFLOW_IMAGE_METADATA_FIELD_NAME]);
    let finalImageMetadata = initialImageMetadata;
    let usedArchiveOnlyWorkflowUpload = false;

    if (values.imageFiles.length > 0) {
      const totalUploads = values.imageFiles.length;
      const assetMetadataByFilename = new Map(
        (options.imageUploadAssets ?? []).map((asset) => [asset.uploadFile.name.toLowerCase(), asset]),
      );
      for (const [index, file] of values.imageFiles.entries()) {
        options.onImageUploadProgress?.({
          total: totalUploads,
          completed: index,
          currentFilename: file.name,
          phase: 'uploading',
        });
        const uploadOptions: RecordsAttachmentUploadOptions | undefined = options.imageUploadAssets?.[index]
          ? {
              driveArchive: {
                stage: 'testing',
                originalFile: options.imageUploadAssets[index].originalFile,
              },
            }
          : undefined;
        const shouldArchiveOnly = recordSource === 'used-gear-workflow' && Boolean(uploadOptions?.driveArchive);
        const uploadResult = await uploadConfiguredAttachment(
          recordSource,
          updatedRecord.id,
          getImageAttachmentFieldId(recordSource),
          file,
          shouldArchiveOnly
            ? {
                ...uploadOptions,
                archiveOnly: true,
              }
            : uploadOptions,
        );

        if (shouldArchiveOnly && uploadResult.archive?.processed) {
          usedArchiveOnlyWorkflowUpload = true;
          finalImageMetadata = appendArchivedStageMetadata(finalImageMetadata, [uploadResult.archive.processed], withArchivedAsset(assetMetadataByFilename, uploadResult.archive.processed.filename, options.imageUploadAssets?.[index]));
        }

        options.onImageUploadProgress?.({
          total: totalUploads,
          completed: index + 1,
          currentFilename: file.name,
          phase: 'uploading',
        });
      }
    }

    if (usedArchiveOnlyWorkflowUpload) {
      options.onImageUploadProgress?.({
        total: values.imageFiles.length,
        completed: values.imageFiles.length,
        currentFilename: '',
        phase: 'finalizing',
      });
      await syncWorkflowImageMetadataForRecord({
        recordSource,
        recordId: updatedRecord.id,
        existingMetadata: initialImageMetadata,
        nextMetadata: finalImageMetadata,
      });
    }

    return {
      recordId: updatedRecord.id,
      sku: values.sku,
      action: 'updated',
    };
  } catch (error) {
    logServiceError('testingForm', 'Error updating Testing form submission', error);
    const serviceError = createServiceError({
      service: 'testingForm',
      code: 'TESTING_FORM_UPDATE_FAILED',
      userMessage: error instanceof WorkflowImageEditError ? error.message : 'Unable to update the Testing fields for this workflow item.',
      retryable: true,
      cause: error,
    });
    const typedError = new Error(serviceError.userMessage) as Error & { serviceError?: ServiceError };
    typedError.serviceError = serviceError;
    throw typedError;
  }
}

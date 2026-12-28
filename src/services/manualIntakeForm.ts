import { getShippingWeightInputError } from '@contracts/shippingWeightInput';
import {
  createConfiguredRecord,
  getConfiguredRecord,
  getConfiguredFieldMetadata,
  updateConfiguredRecord,
  uploadConfiguredAttachment,
} from '@/services/app-api/records';
import {
  buildUsedGearIntakeBaseFields,
  trimToUndefined,
} from '../../aws/src/shared/contracts/usedGearIntakeFields';
import { buildUsedGearItemTitle } from '../../aws/src/shared/contracts/usedGearItemTitle';
import { logServiceError } from '@/services/logger';
import { createServiceError, type ServiceError } from '@/services/serviceErrors';
import { createManualIntakeFormDefaults, todayIsoDate, type ManualIntakeFormOptionFieldName, type ManualIntakeFormValues } from '@/components/tabs/manual-intake/manualIntakeFormSchema';
import { buildPendingReviewAcceptFields, buildWorkflowStatusMoveFields } from '@/services/usedGearWorkflowStatusMove';
import { extractInventoryScalarValue } from '@/services/inventoryDirectory';
import { buildRetailPriceUpdate, RETAIL_PRICE_FIELD_NAME } from '@/services/retailPrice';
import { hasUsedGearPendingReviewPricingPath } from '@/services/usedGearQueue';
import { getUsedGearRecordItemTitle } from '@/services/usedGearItemTitle';
import { getUsedGearWorkflowStatus, type UsedGearWorkflowStatus } from '@/services/usedGearWorkflow';
import type { ListingRecord } from '@/types/records';

const INVENTORY_IMAGE_ATTACHMENT_FIELD_ID = 'fldMXp0EaUHGglU8M';
const WORKFLOW_IMAGE_ATTACHMENT_FIELD_ID = 'fld1zIzmZEciQECah';
const DEFAULT_STATUS = 'Needs Initial Processing';
const WORKFLOW_SOURCE_MANUAL_ENTRY = 'Manual Entry';

const OPTION_FIELD_NAMES = [
  'Component Type',
  'Original Box',
  'Manual',
  'Remote',
  'Power Cable',
  'Shipping Method',
  'Seller Location',
  'How Did You Hear',
  'Original Owner',
  'Smoke Exposure',
] as const satisfies readonly ManualIntakeFormOptionFieldName[];

type ManualIntakeOptionSet = Record<ManualIntakeFormOptionFieldName, string[]>;

// "Other (describe in notes)" was added to Original Box after the field schema was cached;
// seed it here so the UI always shows the option even before a record uses it.
const ORIGINAL_BOX_SEED_OPTIONS = ['Other (describe in notes)'] as const;

export type ManualIntakeRecordSource = 'inventory-directory' | 'used-gear-workflow';

export interface ManualIntakeFormLoadResult {
  source: ManualIntakeRecordSource;
  values: ManualIntakeFormValues;
  itemTitle: string;
  workflowSource?: string;
  workflowStatus?: UsedGearWorkflowStatus | '';
  jotFormSubmissionId?: string;
  /** Offer, Paid or Confirmed Grand Total is set, so the item has a price even with Cost blank. */
  hasNonCostPrice?: boolean;
  /** Trash Status set or Unqualified: the form shows restore and delete instead of Send to Trash. */
  inTrash?: boolean;
}

export interface ManualIntakeFormSubmitResult {
  recordId: string;
  action: 'created' | 'updated';
}

function dedupeOptions(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function getImageAttachmentFieldId(source: ManualIntakeRecordSource): string {
  return source === 'used-gear-workflow'
    ? WORKFLOW_IMAGE_ATTACHMENT_FIELD_ID
    : INVENTORY_IMAGE_ATTACHMENT_FIELD_ID;
}

async function uploadManualIntakeImages(source: ManualIntakeRecordSource, recordId: string, files: File[]): Promise<void> {
  const imageAttachmentFieldId = getImageAttachmentFieldId(source);

  for (const file of files) {
    await uploadConfiguredAttachment(source, recordId, imageAttachmentFieldId, file);
  }
}

async function loadConfiguredManualIntakeRecord(recordId: string): Promise<{ source: ManualIntakeRecordSource; record: ListingRecord }> {
  try {
    const workflowRecord = await getConfiguredRecord('used-gear-workflow', recordId);
    return { source: 'used-gear-workflow', record: workflowRecord };
  } catch {
    const inventoryRecord = await getConfiguredRecord('inventory-directory', recordId);
    return { source: 'inventory-directory', record: inventoryRecord };
  }
}

function buildManualIntakeItemTitle(
  values: ManualIntakeFormValues,
  options: {
    recordId?: string | null;
  } = {},
): string {
  return buildUsedGearItemTitle({
    make: values.make,
    model: values.model,
    componentType: values.componentType,
    serialNumber: values.serialNumber,
    pickUpId: values.pickUpNumber,
    recordId: options.recordId,
  });
}

export async function loadManualIntakeFormValues(recordId: string): Promise<ManualIntakeFormLoadResult> {
  try {
    const { source, record } = await loadConfiguredManualIntakeRecord(recordId);
    const defaults = createManualIntakeFormDefaults();

    return {
      source,
      itemTitle: getUsedGearRecordItemTitle(record.fields, record.id),
      workflowSource: extractInventoryScalarValue(record.fields['Workflow Source']),
      workflowStatus: getUsedGearWorkflowStatus(record.fields) ?? '',
      jotFormSubmissionId: extractInventoryScalarValue(record.fields['JotForm Submission ID']),
      hasNonCostPrice: hasUsedGearPendingReviewPricingPath({ ...record.fields, Cost: null }),
      inTrash: getUsedGearWorkflowStatus(record.fields) === 'Unqualified',
      values: {
        ...defaults,
        sku: extractInventoryScalarValue(record.fields.SKU),
        arrivalDate: extractInventoryScalarValue(record.fields['Arrival Date']).slice(0, 10) || todayIsoDate(),
        pickUpNumber: extractInventoryScalarValue(record.fields['Pick Up ID']),
        ...(() => {
          const full = extractInventoryScalarValue(record.fields['Acquired From']) ?? '';
          const idx = full.lastIndexOf(' ');
          const [rawFirst, rawLast] = idx >= 0
            ? [full.slice(0, idx), full.slice(idx + 1)]
            : [full, ''];
          return {
            sellerFirstName: rawFirst.replace(/,+$/, '').trimEnd(),
            sellerLastName: rawLast,
          };
        })(),
        cost: extractInventoryScalarValue(record.fields.Cost),
        customerCosmeticNotes: extractInventoryScalarValue(record.fields['Customer Cosmetic Notes']),
        customerFunctionalNotes: extractInventoryScalarValue(record.fields['Customer Functional Notes']),
        customerInclusionNotes: extractInventoryScalarValue(record.fields['Customer Inclusion Notes']),
        make: extractInventoryScalarValue(record.fields.Make),
        model: extractInventoryScalarValue(record.fields.Model),
        componentType: extractInventoryScalarValue(record.fields['Component Type']),
        serialNumber: extractInventoryScalarValue(record.fields['Serial Number']),
        voltage: extractInventoryScalarValue(record.fields.Voltage),
        inventoryNotes: extractInventoryScalarValue(record.fields['Inventory Notes']),
        imageFiles: [],
        cosmeticConditionNotes: extractInventoryScalarValue(record.fields['Testing Cosmetic Notes']),
        originalBox: extractInventoryScalarValue(record.fields['Original Box']),
        manual: extractInventoryScalarValue(record.fields.Manual),
        remote: extractInventoryScalarValue(record.fields.Remote),
        powerCable: extractInventoryScalarValue(record.fields['Power Cable']),
        additionalItems: extractInventoryScalarValue(record.fields['Additional Items']),
        weight: extractInventoryScalarValue(record.fields.Weight),
        shippingDims: extractInventoryScalarValue(record.fields['Shipping Dims']),
        shippingMethod: extractInventoryScalarValue(record.fields['Shipping Method']),
        sellerEmail: extractInventoryScalarValue(record.fields['Seller Email']),
        sellerPhone: extractInventoryScalarValue(record.fields['Seller Phone']),
        sellerZipCode: extractInventoryScalarValue(record.fields['Seller Zip Code']),
        sellerLocation: extractInventoryScalarValue(record.fields['Seller Location']),
        howDidYouHear: extractInventoryScalarValue(record.fields['How Did You Hear']),
        originalOwner: extractInventoryScalarValue(record.fields['Original Owner']),
        smokeExposure: extractInventoryScalarValue(record.fields['Smoke Exposure']),
        qualificationNotes: extractInventoryScalarValue(record.fields['Qualification Notes']),
        storageLocation: extractInventoryScalarValue(record.fields['Storage Location']),
        retailPrice: extractInventoryScalarValue(record.fields[RETAIL_PRICE_FIELD_NAME]),
      },
    };
  } catch (error) {
    logServiceError('manualIntakeForm', `Error loading Manual Intake form values for ${recordId}`, error);
    const serviceError = createServiceError({
      service: 'manualIntakeForm',
      code: 'MANUAL_INTAKE_LOAD_FAILED',
      userMessage: 'Unable to load the selected inventory record into Manual Intake.',
      retryable: true,
      cause: error,
    });
    const typedError = new Error(serviceError.userMessage) as Error & { serviceError?: ServiceError };
    typedError.serviceError = serviceError;
    throw typedError;
  }
}

export async function loadManualIntakeFormOptionSets(): Promise<ManualIntakeOptionSet> {
  try {
    const fields = await getConfiguredFieldMetadata('inventory-directory');

    return OPTION_FIELD_NAMES.reduce<ManualIntakeOptionSet>((acc, fieldName) => {
      const field = fields.find((entry) => entry.name === fieldName);
      const choices = (field?.options?.choices ?? []).map((choice) => choice.name);
      const seedOptions = fieldName === 'Original Box' ? ORIGINAL_BOX_SEED_OPTIONS : [];
      acc[fieldName] = dedupeOptions([...choices, ...seedOptions]);
      return acc;
    }, {
      'Component Type': [],
      'Original Box': [],
      Manual: [],
      Remote: [],
      'Power Cable': [],
      'Shipping Method': [],
      'Seller Location': [],
      'How Did You Hear': [],
      'Original Owner': [],
      'Smoke Exposure': [],
    });
  } catch (error) {
    logServiceError('manualIntakeForm', 'Error loading Manual Intake form option sets', error);
    const serviceError = createServiceError({
      service: 'manualIntakeForm',
      code: 'MANUAL_INTAKE_OPTIONS_FAILED',
      userMessage: 'Unable to load the Manual Intake form options.',
      retryable: true,
      cause: error,
    });
    const typedError = new Error(serviceError.userMessage) as Error & { serviceError?: ServiceError };
    typedError.serviceError = serviceError;
    throw typedError;
  }
}

/** Where a new manual intake item starts: already accepted, waiting for the gear to arrive. */
export const MANUAL_INTAKE_START_STATUS: UsedGearWorkflowStatus = 'Accepted - Awaiting Arrival';

export async function submitManualIntakeForm(
  values: ManualIntakeFormValues,
  recordId?: string | null,
  options: {
    recordSource?: ManualIntakeRecordSource;
    /** Saved as Accepted By when a status move accepts the item. */
    userName?: string;
    /** Moves the item to this status in the same save; only set from the Workflow Status dropdown. Saving never moves an item otherwise. */
    workflowStatus?: UsedGearWorkflowStatus;
  } = {},
): Promise<ManualIntakeFormSubmitResult> {
  const weightError = getShippingWeightInputError(values.weight);
  if (weightError) throw new Error(weightError);
  const retailPriceFields = buildRetailPriceUpdate(values.retailPrice);

  // A SKU is saved like any other field, with the Arrival Date it implies. It never moves the item.
  const normalizedSku = values.sku.trim();
  const skuFields: Record<string, unknown> = normalizedSku
    ? { SKU: normalizedSku, 'Arrival Date': trimToUndefined(values.arrivalDate) }
    : {};
  const buildStatusMoveFields = (currentFields: Record<string, unknown>, status: UsedGearWorkflowStatus) => {
    const nowIso = new Date().toISOString();
    return {
      ...buildPendingReviewAcceptFields(currentFields, status, options.userName ?? '', nowIso),
      ...buildWorkflowStatusMoveFields(currentFields, status, nowIso),
    };
  };
  const costValue = trimToUndefined(values.cost);

  const baseFields = buildUsedGearIntakeBaseFields({
    pickUpNumber: values.pickUpNumber,
    acquiredFrom: [values.sellerFirstName, values.sellerLastName].filter(Boolean).join(' ').trim() || undefined,
    cost: costValue,
    customerCosmeticNotes: values.customerCosmeticNotes,
    customerFunctionalNotes: values.customerFunctionalNotes,
    customerInclusionNotes: values.customerInclusionNotes,
    status: recordId ? undefined : DEFAULT_STATUS,
    make: values.make,
    model: values.model,
    componentType: values.componentType,
    serialNumber: values.serialNumber,
    voltage: values.voltage,
    inventoryNotes: values.inventoryNotes,
    cosmeticConditionNotes: values.cosmeticConditionNotes,
    originalBox: values.originalBox,
    manual: values.manual,
    remote: values.remote,
    powerCable: values.powerCable,
    additionalItems: values.additionalItems,
    weight: values.weight,
    shippingDims: values.shippingDims,
    shippingMethod: values.shippingMethod,
    sellerEmail: values.sellerEmail,
    sellerPhone: values.sellerPhone,
    sellerZipCode: values.sellerZipCode,
    sellerLocation: values.sellerLocation,
    howDidYouHear: values.howDidYouHear,
    originalOwner: values.originalOwner,
    smokeExposure: values.smokeExposure,
  });
  const intakeFields = baseFields;

  if (recordId) {
    try {
      const writeSource = options.recordSource ?? 'inventory-directory';
      const itemTitle = buildManualIntakeItemTitle(values, { recordId });
      const moveFields = writeSource === 'used-gear-workflow' && options.workflowStatus
        ? buildStatusMoveFields((await getConfiguredRecord(writeSource, recordId)).fields, options.workflowStatus)
        : {};
      const reviewFields = writeSource === 'used-gear-workflow'
        ? { 'Qualification Notes': values.qualificationNotes.trim() || null, 'Storage Location': values.storageLocation.trim() || null, ...retailPriceFields }
        : {};
      const fieldsToUpdate = { ...intakeFields, ...skuFields, ...reviewFields, ...moveFields, 'Item Title': itemTitle };
      const updatedRecord = await updateConfiguredRecord(
        writeSource,
        recordId,
        fieldsToUpdate,
        { typecast: true },
      );

      if (values.imageFiles.length > 0) {
        await uploadManualIntakeImages(writeSource, updatedRecord.id, values.imageFiles);
      }

      return {
        recordId: updatedRecord.id,
        action: 'updated',
      };
    } catch (error) {
      logServiceError('manualIntakeForm', `Error updating Manual Intake submission ${recordId}`, error);
      const serviceError = createServiceError({
        service: 'manualIntakeForm',
        code: 'MANUAL_INTAKE_UPDATE_FAILED',
        userMessage: 'Unable to update the Manual Intake fields for this inventory record.',
        retryable: true,
        cause: error,
      });
      const typedError = new Error(serviceError.userMessage) as Error & { serviceError?: ServiceError };
      typedError.serviceError = serviceError;
      throw typedError;
    }
  }

  let lastError: unknown = null;

  // Manual intake is approved on entry (#30): only Quote Requests wait in Pending Review. The new item starts at
  // Awaiting Arrival and, like any item, moves on only through the Workflow Status dropdown.
  const createWorkflowFields = {
    'Workflow Source': WORKFLOW_SOURCE_MANUAL_ENTRY,
    ...buildStatusMoveFields({ 'Workflow Status': 'Pending Review' }, MANUAL_INTAKE_START_STATUS),
  };

  try {
    const initialItemTitle = buildManualIntakeItemTitle(values);
    const createdRecord = await createConfiguredRecord(
      'used-gear-workflow',
      { ...intakeFields, ...createWorkflowFields, ...skuFields, 'Item Title': initialItemTitle },
      { typecast: true },
    );

    const finalItemTitle = buildManualIntakeItemTitle(values, { recordId: createdRecord.id });
    if (finalItemTitle !== initialItemTitle) {
      await updateConfiguredRecord('used-gear-workflow', createdRecord.id, {
        'Item Title': finalItemTitle,
      }, { typecast: true });
    }

    if (values.imageFiles.length > 0) {
      await uploadManualIntakeImages('used-gear-workflow', createdRecord.id, values.imageFiles);
    }

    return {
      recordId: createdRecord.id,
      action: 'created',
    };
  } catch (error) {
    lastError = error;
  }

  logServiceError('manualIntakeForm', 'Error creating Manual Intake submission', lastError);
  const serviceError = createServiceError({
    service: 'manualIntakeForm',
    code: 'MANUAL_INTAKE_SUBMIT_FAILED',
    userMessage: 'Unable to submit the Manual Intake form.',
    retryable: true,
    cause: lastError,
  });
  const typedError = new Error(serviceError.userMessage) as Error & { serviceError?: ServiceError };
  typedError.serviceError = serviceError;
  throw typedError;
}

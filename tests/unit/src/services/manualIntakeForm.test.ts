import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListingRecord } from '@/types/records';

vi.mock('@/services/app-api/records', () => ({
  createConfiguredRecord: vi.fn(),
  getConfiguredRecord: vi.fn(),
  getConfiguredFieldMetadata: vi.fn(),
  updateConfiguredRecord: vi.fn(),
  uploadConfiguredAttachment: vi.fn(),
}));

vi.mock('@/services/inventoryDirectory', () => ({
  extractInventoryScalarValue: (value: unknown): string => {
    if (value == null) return '';
    if (Array.isArray(value)) {
      const firstValue = value.find((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
      return firstValue ?? '';
    }
    if (typeof value === 'object') {
      if ('text' in value && typeof value.text === 'string') return value.text.trim();
      if ('name' in value && typeof value.name === 'string') return value.name.trim();
    }
    return String(value);
  },
}));

import { createConfiguredRecord, getConfiguredRecord, updateConfiguredRecord, uploadConfiguredAttachment } from '@/services/app-api/records';
import { createManualIntakeFormDefaults, manualIntakeFormFields, todayIsoDate, type ManualIntakeFormValues } from '@/components/tabs/manual-intake/manualIntakeFormSchema';
import { loadManualIntakeFormValues, submitManualIntakeForm } from '@/services/manualIntakeForm';

function buildRecord(fields: Record<string, unknown>): ListingRecord {
  return {
    id: 'recIncoming123',
    createdTime: '2026-05-05T12:00:00.000Z',
    fields,
  };
}

describe('manualIntakeForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects a weight that is not one total number before writing anything', async () => {
    await expect(submitManualIntakeForm({ ...createManualIntakeFormDefaults(), weight: '45 lbs each' }, 'recIncoming123'))
      .rejects.toThrow('Weight must be one total number in pounds');
    expect(createConfiguredRecord).not.toHaveBeenCalled();
    expect(updateConfiguredRecord).not.toHaveBeenCalled();
  });

  it('loads Manual Intake values for the full schema field set', async () => {
    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Pick Up ID': 'PU-42',
      'Acquired From': 'Walk-in seller',
      Cost: 1499.5,
      'Customer Cosmetic Notes': 'Seller says very clean faceplate.',
      'Customer Functional Notes': 'Seller reports fully working on both channels.',
      'Customer Inclusion Notes': 'Original cage and spare tubes included.',
      Status: 'Ready to Test',
      Make: 'McIntosh',
      Model: 'MC275',
      'Component Type': ['Amplifier'],
      'Serial Number': 'SN-123',
      Voltage: '120V',
      'Inventory Notes': 'Initial notes',
      'Testing Cosmetic Notes': 'Very clean',
      'Original Box': ['Yes'],
      Manual: ['Included'],
      Remote: ['No'],
      'Power Cable': ['Included'],
      'Additional Items': 'Spare tubes',
      Weight: '68 lbs',
      'Shipping Dims': '27x25x11',
      'Shipping Method': ['Freight'],
    }));

    const result = await loadManualIntakeFormValues('recIncoming123');

    expect(result).toEqual({
      source: 'used-gear-workflow',
      itemTitle: 'McIntosh MC275 - Incoming123',
      workflowSource: '',
      workflowStatus: '',
      jotFormSubmissionId: '',
      hasNonCostPrice: false,
      inTrash: false,
      values: {
        sku: '',
        arrivalDate: todayIsoDate(),
        pickUpNumber: 'PU-42',
        sellerFirstName: 'Walk-in',
        sellerLastName: 'seller',
        cost: '1499.5',
        customerCosmeticNotes: 'Seller says very clean faceplate.',
        customerFunctionalNotes: 'Seller reports fully working on both channels.',
        customerInclusionNotes: 'Original cage and spare tubes included.',
        make: 'McIntosh',
        model: 'MC275',
        componentType: 'Amplifier',
        serialNumber: 'SN-123',
        voltage: '120V',
        inventoryNotes: 'Initial notes',
        imageFiles: [],
        cosmeticConditionNotes: 'Very clean',
        originalBox: 'Yes',
        manual: 'Included',
        remote: 'No',
        powerCable: 'Included',
        additionalItems: 'Spare tubes',
        weight: '68 lbs',
        shippingDims: '27x25x11',
        shippingMethod: 'Freight',
        sellerEmail: '',
        sellerPhone: '',
        sellerZipCode: '',
        sellerLocation: '',
        howDidYouHear: '',
        originalOwner: '',
        smokeExposure: '',
        qualificationNotes: '',
        storageLocation: '',
        retailPrice: '',
      },
    });
  });

  it('returns workflow metadata for JotForm-backed intake rows', async () => {
    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Source': 'JotForm',
      'JotForm Submission ID': 'sub-777',
    }));

    const result = await loadManualIntakeFormValues('recIncoming123');

    expect(result.workflowSource).toBe('JotForm');
    expect(result.jotFormSubmissionId).toBe('sub-777');
  });

  it('falls back to the inventory source when the workflow source misses the row', async () => {
    vi.mocked(getConfiguredRecord)
      .mockRejectedValueOnce(new Error('Missing operational record'))
      .mockResolvedValueOnce(buildRecord({ SKU: 'INV-1' }));

    const result = await loadManualIntakeFormValues('recIncoming123');

    expect(result.source).toBe('inventory-directory');
    expect(result.values.make).toBe('');
  });

  it('submits every non-file Manual Intake schema field and uploads images', async () => {
    const values: ManualIntakeFormValues = {
      pickUpNumber: 'PU-42',
      sellerFirstName: 'Walk-in seller',
      sellerLastName: '',
      cost: '1499.5',
      customerCosmeticNotes: 'Seller says very clean faceplate.',
      customerFunctionalNotes: 'Seller reports no hum or crackle.',
      customerInclusionNotes: 'Original cage included.',
      make: 'McIntosh',
      model: 'MC275',
      componentType: 'Amplifier',
      serialNumber: 'SN-123',
      voltage: '120V',
      inventoryNotes: 'Initial notes',
      imageFiles: [new File(['image'], 'front.jpg', { type: 'image/jpeg' })],
      cosmeticConditionNotes: 'Very clean',
      originalBox: 'Yes',
      manual: 'Included',
      remote: 'No',
      powerCable: 'Included',
      additionalItems: 'Spare tubes',
      weight: '68 lbs',
      shippingDims: '27x25x11',
      shippingMethod: 'Freight',
      sellerEmail: 'seller@example.com',
      sellerPhone: '(212) 555-0100',
      sellerZipCode: '10001',
      sellerLocation: 'Greater NYC',
      howDidYouHear: 'Friend',
      originalOwner: 'Yes - original owner',
      smokeExposure: 'No, smoke-free home',
      sku: '',
      arrivalDate: '',
      qualificationNotes: '',
      storageLocation: '',
      retailPrice: '',
    };

    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));

    const result = await submitManualIntakeForm(values, 'recIncoming123');

    expect(result).toEqual({
      recordId: 'recIncoming123',
      action: 'updated',
    });

    expect(createConfiguredRecord).not.toHaveBeenCalled();
    expect(updateConfiguredRecord).toHaveBeenCalledWith(
      'inventory-directory',
      'recIncoming123',
      {
        'Pick Up ID': 'PU-42',
        'Acquired From': 'Walk-in seller',
        Cost: 1499.5,
        'Customer Cosmetic Notes': 'Seller says very clean faceplate.',
        'Customer Functional Notes': 'Seller reports no hum or crackle.',
        'Customer Inclusion Notes': 'Original cage included.',
        'Item Title': 'McIntosh MC275 - Incoming123',
        Make: 'McIntosh',
        Model: 'MC275',
        'Component Type': ['Amplifier'],
        'Serial Number': 'SN-123',
        Voltage: '120V',
        'Inventory Notes': 'Initial notes',
        'Testing Cosmetic Notes': 'Very clean',
        'Original Box': ['Yes'],
        Manual: ['Included'],
        Remote: ['No'],
        'Power Cable': ['Included'],
        'Additional Items': 'Spare tubes',
        Weight: '68 lbs',
        'Shipping Dims': '27x25x11',
        'Shipping Method': ['Freight'],
        'Seller Email': 'seller@example.com',
        'Seller Phone': '(212) 555-0100',
        'Seller Zip Code': '10001',
        'Seller Location': 'Greater NYC',
        'How Did You Hear': 'Friend',
        'Original Owner': 'Yes - original owner',
        'Smoke Exposure': 'No, smoke-free home',
      },
      { typecast: true },
    );

    const submittedFields = vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2] ?? {};
    expect(Object.keys(submittedFields).sort()).toEqual(
      [...new Set(
        manualIntakeFormFields
          // SKU and Arrival Date are written only when a SKU accepts the item (covered below).
          .filter((field) => field.type !== 'file' && field.name !== 'sku' && field.name !== 'arrivalDate')
          .map((field) => field.airtableFieldName)
          .concat(['Item Title', 'Voltage']),
      )].sort(),
    );

    expect(uploadConfiguredAttachment).toHaveBeenCalledWith(
      'inventory-directory',
      'recIncoming123',
      'fldMXp0EaUHGglU8M',
      values.imageFiles[0],
    );
  });

  it('normalizes currency-style cost strings without changing the intended amount', async () => {
    const values: ManualIntakeFormValues = {
      pickUpNumber: 'PU-10000',
      sellerFirstName: 'Seller',
      sellerLastName: 'One',
      cost: '$10,000',
      customerCosmeticNotes: '',
      customerFunctionalNotes: '',
      customerInclusionNotes: '',
      make: 'Luxman',
      model: 'L-509X',
      componentType: 'Amplifier',
      serialNumber: '',
      voltage: '',
      inventoryNotes: '',
      imageFiles: [],
      cosmeticConditionNotes: '',
      originalBox: '',
      manual: '',
      remote: '',
      powerCable: '',
      additionalItems: '',
      weight: '',
      shippingDims: '',
      shippingMethod: '',
      sellerEmail: '',
      sellerPhone: '',
      sellerZipCode: '',
      sellerLocation: '',
      howDidYouHear: '',
      originalOwner: '',
      smokeExposure: '',
      sku: '',
      arrivalDate: '',
      qualificationNotes: '',
      storageLocation: '',
      retailPrice: '',
    };

    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));

    await submitManualIntakeForm(values, 'recIncoming123');

    expect(updateConfiguredRecord).toHaveBeenCalled();
    const submittedFields = vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2] ?? {};
    expect(submittedFields.Cost).toBe(10000);
  });

  it('creates manual-entry rows through the workflow source, already accepted', async () => {
    const values: ManualIntakeFormValues = {
      pickUpNumber: 'PU-77',
      sellerFirstName: 'Phone',
      sellerLastName: 'deal',
      cost: '999',
      customerCosmeticNotes: 'Seller reports light edge wear.',
      customerFunctionalNotes: 'Seller says both channels work.',
      customerInclusionNotes: 'Power cable only.',
      make: 'Marantz',
      model: 'Model 8B',
      componentType: 'Amplifier',
      serialNumber: '',
      voltage: '120V',
      inventoryNotes: 'Manual intake',
      imageFiles: [],
      cosmeticConditionNotes: '',
      originalBox: '',
      manual: '',
      remote: '',
      powerCable: '',
      additionalItems: '',
      weight: '',
      shippingDims: '',
      shippingMethod: '',
      sellerEmail: '',
      sellerPhone: '',
      sellerZipCode: '',
      sellerLocation: '',
      howDidYouHear: '',
      originalOwner: '',
      smokeExposure: '',
      sku: '',
      arrivalDate: '',
      qualificationNotes: '',
      storageLocation: '',
      retailPrice: '',
    };

    vi.mocked(createConfiguredRecord).mockResolvedValue(buildRecord({}));

    const result = await submitManualIntakeForm(values, null);

    expect(result.action).toBe('created');
    expect(createConfiguredRecord).toHaveBeenCalledWith(
      'used-gear-workflow',
      expect.objectContaining({
        'Workflow Source': 'Manual Entry',
        'Workflow Status': 'Accepted - Awaiting Arrival',
        'Item Title': 'Marantz Model 8B',
        'Qualification Complete': true,
        'Customer Cosmetic Notes': 'Seller reports light edge wear.',
        'Customer Functional Notes': 'Seller says both channels work.',
        'Customer Inclusion Notes': 'Power cable only.',
      }),
      { typecast: true },
    );
    expect(updateConfiguredRecord).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recIncoming123',
      {
        'Item Title': 'Marantz Model 8B - Incoming123',
      },
      { typecast: true },
    );
  });

  it('uploads create-mode intake images through workflow source attachment route', async () => {
    const values: ManualIntakeFormValues = {
      pickUpNumber: 'PU-88',
      sellerFirstName: 'Grouped',
      sellerLastName: 'Intake',
      cost: '1250',
      customerCosmeticNotes: 'Clean unit',
      customerFunctionalNotes: 'Powers on',
      customerInclusionNotes: 'Power cable included',
      make: 'McIntosh',
      model: 'MC225',
      componentType: 'Stereo Tube Power Amplifier',
      serialNumber: '',
      voltage: '120V',
      inventoryNotes: '',
      imageFiles: [new File(['image-a'], 'front.jpg', { type: 'image/jpeg' })],
      cosmeticConditionNotes: '',
      originalBox: '',
      manual: '',
      remote: '',
      powerCable: '',
      additionalItems: '',
      weight: '',
      shippingDims: '',
      shippingMethod: '',
      sellerEmail: '',
      sellerPhone: '',
      sellerZipCode: '',
      sellerLocation: '',
      howDidYouHear: '',
      originalOwner: '',
      smokeExposure: '',
      sku: '',
      arrivalDate: '',
      qualificationNotes: '',
      storageLocation: '',
      retailPrice: '',
    };

    vi.mocked(createConfiguredRecord).mockResolvedValue(buildRecord({}));

    await submitManualIntakeForm(values, null);

    expect(uploadConfiguredAttachment).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recIncoming123',
      'fld1zIzmZEciQECah',
      values.imageFiles[0],
    );
  });

  it('creates an item with a SKU at Awaiting Arrival: the SKU is saved but never moves it further', async () => {
    vi.mocked(createConfiguredRecord).mockResolvedValue(buildRecord({}));
    const values = { ...createManualIntakeFormDefaults(), cost: '900', make: 'McIntosh', model: 'MC252', componentType: 'Amplifier', sku: '12500', arrivalDate: '2026-12-18' };

    await submitManualIntakeForm(values, null, { userName: 'Adam' });

    const fields = vi.mocked(createConfiguredRecord).mock.calls[0]?.[1] ?? {};
    expect(fields).toEqual(expect.objectContaining({
      'Workflow Source': 'Manual Entry',
      'Workflow Status': 'Accepted - Awaiting Arrival',
      'Qualification Complete': true,
      'Accepted By': 'Adam',
      SKU: '12500',
      'Arrival Date': '2026-12-18',
    }));
    expect(fields).not.toHaveProperty('Processing Signed By');
  });

  it('creates an item without a SKU approved on entry, never in Pending Review', async () => {
    vi.mocked(createConfiguredRecord).mockResolvedValue(buildRecord({}));
    const values = { ...createManualIntakeFormDefaults(), cost: '900', make: 'McIntosh', model: 'MC252', componentType: 'Amplifier' };

    await submitManualIntakeForm(values, null, { userName: 'Adam' });

    const fields = vi.mocked(createConfiguredRecord).mock.calls[0]?.[1] ?? {};
    expect(fields).toEqual(expect.objectContaining({
      'Workflow Status': 'Accepted - Awaiting Arrival',
      'Qualification Complete': true,
      'Accepted By': 'Adam',
      'Accepted At': expect.any(String),
      'Trash Status': null,
      'Unqualified Reason': null,
    }));
    expect(fields).not.toHaveProperty('SKU');
    expect(fields).not.toHaveProperty('Arrival Date');
  });

  it('saves a SKU on a Pending Review item without moving it', async () => {
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));
    const values = { ...createManualIntakeFormDefaults(), cost: '900', make: 'McIntosh', model: 'MC252', componentType: 'Amplifier', sku: '12500', arrivalDate: '2026-12-18' };

    await submitManualIntakeForm(values, 'recIncoming123', { recordSource: 'used-gear-workflow', userName: 'Adam' });

    const fields = vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2] ?? {};
    expect(fields).toEqual(expect.objectContaining({ SKU: '12500', 'Arrival Date': '2026-12-18' }));
    expect(fields).not.toHaveProperty('Workflow Status');
    expect(fields).not.toHaveProperty('Qualification Complete');
  });

  it('moves the item only when a status is chosen, accepting it on the way out of Pending Review', async () => {
    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({ 'Workflow Status': 'Pending Review' }));
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));
    const values = { ...createManualIntakeFormDefaults(), cost: '900', make: 'McIntosh', model: 'MC252', componentType: 'Amplifier', sku: '12500', arrivalDate: '2026-12-18' };

    await submitManualIntakeForm(values, 'recIncoming123', { recordSource: 'used-gear-workflow', userName: 'Adam', workflowStatus: 'Testing In Progress' });

    expect(vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2]).toEqual(expect.objectContaining({
      'Workflow Status': 'Testing In Progress',
      SKU: '12500',
      'Qualification Complete': true,
      'Accepted By': 'Adam',
    }));
  });
  it('loads the review fields, whether a non-Cost price exists, and whether the item is in Trash', async () => {
    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Unqualified',
      'Qualification Notes': 'Clean unit',
      'Storage Location': 'Shelf B2',
      'Offer Amount': 400,
    }));

    const result = await loadManualIntakeFormValues('recIncoming123');

    expect(result.values.qualificationNotes).toBe('Clean unit');
    expect(result.values.storageLocation).toBe('Shelf B2');
    expect(result.hasNonCostPrice).toBe(true);
    expect(result.inTrash).toBe(true);
  });

  it('does not count Cost alone as a non-Cost price', async () => {
    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({ 'Workflow Status': 'Pending Review', Cost: 900 }));

    const result = await loadManualIntakeFormValues('recIncoming123');

    expect(result.hasNonCostPrice).toBe(false);
    expect(result.inTrash).toBe(false);
  });

  it('saves Qualification Notes and Storage Location with a workflow item, clearing blanks', async () => {
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));
    const values = { ...createManualIntakeFormDefaults(), cost: '900', make: 'McIntosh', model: 'MC252', componentType: 'Amplifier', qualificationNotes: ' Clean unit ', storageLocation: '' };

    await submitManualIntakeForm(values, 'recIncoming123', { recordSource: 'used-gear-workflow' });

    expect(vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2]).toEqual(expect.objectContaining({
      'Qualification Notes': 'Clean unit',
      'Storage Location': null,
    }));
  });

  it('leaves the review fields alone on an inventory-directory record', async () => {
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));
    const values = { ...createManualIntakeFormDefaults(), cost: '900', make: 'McIntosh', model: 'MC252', componentType: 'Amplifier', qualificationNotes: 'Note' };

    await submitManualIntakeForm(values, 'recIncoming123', { recordSource: 'inventory-directory' });

    const fields = vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2] ?? {};
    expect(fields).not.toHaveProperty('Qualification Notes');
    expect(fields).not.toHaveProperty('Storage Location');
  });

  it('saves Retail Price as a number, clears a blank and rejects text', async () => {
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));
    const base = { ...createManualIntakeFormDefaults(), cost: '900', make: 'McIntosh', model: 'MC252', componentType: 'Amplifier' };
    const save = (retailPrice: string) => submitManualIntakeForm({ ...base, retailPrice }, 'recIncoming123', { recordSource: 'used-gear-workflow' });

    await save('$4,500');
    await save('');
    const saved = vi.mocked(updateConfiguredRecord).mock.calls.map((call) => call[2]['Retail Price']);
    expect(saved).toEqual([4500, null]);

    await expect(save('about 4500')).rejects.toThrow('Retail Price must be a dollar amount');
    expect(updateConfiguredRecord).toHaveBeenCalledTimes(2);
  });
});

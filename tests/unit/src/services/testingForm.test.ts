import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListingRecord } from '@/types/records';

vi.mock('@/services/app-api/records', () => ({
  createConfiguredRecord: vi.fn(),
  getConfiguredRecord: vi.fn(),
  getConfiguredFieldMetadata: vi.fn(),
  updateConfiguredRecord: vi.fn(),
  uploadConfiguredAttachment: vi.fn(),
}));

vi.mock('@/services/currentUserAudit', () => ({
  resolveCurrentActorName: vi.fn(() => 'Taylor Reviewer'),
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
import { createTestingFormDefaults, testingFormFields, type TestingFormValues } from '@/components/tabs/testing/testingFormSchema';
import { loadTestingFormValues, submitTestingForm } from '@/services/testingForm';

function buildRecord(fields: Record<string, unknown>): ListingRecord {
  return {
    id: 'recTesting123',
    createdTime: '2026-05-05T12:00:00.000Z',
    fields,
  };
}

describe('testingForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(uploadConfiguredAttachment).mockResolvedValue({ uploaded: true });
  });

  it('rejects a shipping weight that is not one total number before reading or writing anything', async () => {
    await expect(submitTestingForm({ ...createTestingFormDefaults(), shippingWeight: '48, 43, 20 lbs' }, 'recTesting123', { recordSource: 'used-gear-workflow' }))
      .rejects.toThrow('Weight must be one total number in pounds');
    expect(getConfiguredRecord).not.toHaveBeenCalled();
    expect(updateConfiguredRecord).not.toHaveBeenCalled();
    expect(uploadConfiguredAttachment).not.toHaveBeenCalled();
  });

  it('loads Testing values from the authoritative operational record and returns customer reference notes', async () => {
    vi.mocked(getConfiguredRecord).mockImplementation(async (source) => {
      if (source === 'used-gear-workflow') {
        return buildRecord({
          'Workflow Status': 'Testing In Progress',
          SKU: 'SKU-100',
          'Arrival Date': '2026-04-01T00:00:00.000Z',
          'Acquired From': 'Walk-in seller',
          Make: 'McIntosh',
          Model: 'MC275',
          'Component Type': ['Amplifier'],
          Cost: 1499.5,
          'Inventory Notes': 'Initial notes',
          'Serial Number': 'SN-123',
          Voltage: '120V',
          'Audiogon Rating': ['8/10'],
          'Testing Cosmetic Notes': 'Very clean',
          'Original Box': ['Yes'],
          Manual: ['Included'],
          Remote: ['No'],
          'Power Cable': ['Included'],
          'Additional Items': 'Spare tubes',
          'Storage Location': 'Shelf B',
          'Shipping Weight': '68 lbs',
          'Shipping Dims': '27x25x11',
          'Shipping Method': ['Freight'],
          'Testing Notes': 'Passed bench test',
          'Testing Time': 5400,
          'Service Notes': 'Bias adjusted',
          'Service Time': 1800,
          'Photography Cosmetic Notes': 'Photography noted scratches on the top cover.',
          Tested: '2026-04-05T00:00:00.000Z',
          Status: 'Tested',
          'Customer Cosmetic Notes': 'Faceplate has one small nick.',
          'Customer Functional Notes': 'Seller reports both channels are working.',
          'Customer Inclusion Notes': 'Original cage and manual included.',
          Images: [
            { id: 'att-1', url: '/api/media/used-gear-workflow/front.jpg', filename: 'front.jpg' },
          ],
          'Workflow Image Metadata JSON': JSON.stringify([
            {
              attachmentId: 'att-1',
              url: '/api/media/used-gear-workflow/front.jpg',
              filename: 'front.jpg',
              alt: 'Front panel straight-on',
              sortOrder: 1,
              sourceStage: 'testing',
              includedInListing: true,
            },
          ]),
        });
      }

      throw new Error('inventory fallback should not be used in this test');
    });

    const result = await loadTestingFormValues('recTesting123');

    expect(result).toEqual({
      source: 'used-gear-workflow',
      itemTitle: 'McIntosh MC275 - Testing123',
      workflowStatus: 'Testing In Progress',
      customerReference: {
        cosmeticNotes: 'Faceplate has one small nick.',
        functionalNotes: 'Seller reports both channels are working.',
        inclusionNotes: 'Original cage and manual included.',
      },
      stageContext: {
        existingAttachments: [
          { id: 'att-1', url: '/api/media/used-gear-workflow/front.jpg', filename: 'front.jpg' },
        ],
        referenceAttachments: [],
        imageMetadata: [
          {
            attachmentId: 'att-1',
            url: '/api/media/used-gear-workflow/front.jpg',
            filename: 'front.jpg',
            alt: 'Front panel straight-on',
            sortOrder: 1,
            sourceStage: 'testing',
            includedInListing: true,
            createdAt: undefined,
            updatedAt: undefined,
          },
        ],
      },
      values: {
        sku: 'SKU-100',
        arrivalDate: '2026-04-01',
        acquiredFrom: 'Walk-in seller',
        make: 'McIntosh',
        model: 'MC275',
        componentType: 'Amplifier',
        cost: '1499.5',
        inventoryNotes: 'Initial notes',
        serialNumber: 'SN-123',
        voltage: '120V',
        audiogonRating: '8/10',
        cosmeticConditionNotes: 'Very clean',
        originalBox: 'Yes',
        manual: 'Included',
        remote: 'No',
        powerCable: 'Included',
        additionalItems: 'Spare tubes',
        storageLocation: 'Shelf B',
        shippingWeight: '68 lbs',
        shippingDims: '27x25x11',
        shippingMethod: 'Freight',
        imageFiles: [],
        testingNotes: 'Passed bench test',
        testingTimeMinutes: '90',
        serviceNotes: 'Bias adjusted',
        serviceTimeMinutes: '30',
        testingDate: '2026-04-05',
        status: 'Tested',
      },
    });
  });

  it('rejects records that are not approved workflow intake items', async () => {
    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      SKU: 'SKU-100',
      Make: 'Luxman',
      Model: 'L-507',
      'Component Type': ['Amplifier'],
      'Workflow Status': 'Pending Review',
    }));

    await expect(loadTestingFormValues('recTesting123')).rejects.toThrow('Unable to load the selected inventory record into Testing.');
  });

  it('submits every non-file Testing schema field and uploads images when moving the item to Photography', async () => {
    const values: TestingFormValues = {
      sku: 'SKU-100',
      arrivalDate: '2026-04-01',
      acquiredFrom: 'Walk-in seller',
      make: 'McIntosh',
      model: 'MC275',
      componentType: 'Amplifier',
      cost: '1499.5',
      inventoryNotes: 'Initial notes',
      serialNumber: 'SN-123',
      voltage: '120V',
      audiogonRating: '8/10',
      cosmeticConditionNotes: 'Very clean',
      originalBox: 'Yes',
      manual: 'Included',
      remote: 'No',
      powerCable: 'Included',
      additionalItems: 'Spare tubes',
      storageLocation: ' Bin 6 ',
      shippingWeight: '68 lbs',
      shippingDims: '27x25x11',
      shippingMethod: 'Freight',
      imageFiles: [new File(['image'], 'front.jpg', { type: 'image/jpeg' })],
      testingNotes: 'Passed bench test',
      testingTimeMinutes: '90',
      serviceNotes: 'Bias adjusted',
      serviceTimeMinutes: '30',
      testingDate: '2026-04-05',
      status: 'Tested',
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Testing In Progress',
      'Photography Signed At': '2026-05-04T12:00:00.000Z',
      'Photography Signed By': 'Phoebe Photographer',
    }));
    vi.mocked(updateConfiguredRecord).mockResolvedValue({
      id: 'recTesting123',
      createdTime: '2026-05-05T12:00:00.000Z',
      fields: {},
    });

    const result = await submitTestingForm(values, 'recTesting123', {
      recordSource: 'used-gear-workflow',
      workflowStatus: 'Photography In Progress',
    });

    expect(result).toEqual({
      recordId: 'recTesting123',
      sku: 'SKU-100',
      action: 'updated',
    });

    expect(createConfiguredRecord).not.toHaveBeenCalled();
    expect(updateConfiguredRecord).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recTesting123',
      expect.objectContaining({
        SKU: 'SKU-100',
        'Item Title': 'McIntosh MC275 - Testing123',
        'Arrival Date': '2026-04-01',
        'Acquired From': 'Walk-in seller',
        Make: 'McIntosh',
        Model: 'MC275',
        'Component Type': ['Amplifier'],
        Cost: 1499.5,
        'Inventory Notes': 'Initial notes',
        'Serial Number': 'SN-123',
        Voltage: '120V',
        'Audiogon Rating': ['8/10'],
        'Testing Cosmetic Notes': 'Very clean',
        'Original Box': ['Yes'],
        Manual: ['Included'],
        Remote: ['No'],
        'Power Cable': ['Included'],
        'Additional Items': 'Spare tubes',
        'Storage Location': 'Bin 6',
        'Shipping Weight': '68 lbs',
        'Shipping Dims': '27x25x11',
        'Shipping Method': ['Freight'],
        'Testing Notes': 'Passed bench test',
        'Testing Time': 5400,
        'Service Notes': 'Bias adjusted',
        'Service Time': 1800,
        Tested: '2026-04-05',
        Status: 'Tested',
        'Workflow Status': 'Photography In Progress',
      }),
      { typecast: true },
    );

    const submittedFields = vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2] ?? {};
    expect(Object.keys(submittedFields).sort()).toEqual(
      testingFormFields
        .filter((field) => field.type !== 'file')
        .map((field) => field.airtableFieldName)
        .concat([
          'Item Title',
          'Workflow Status',
        ])
        .sort(),
    );

    expect(uploadConfiguredAttachment).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recTesting123',
      'fld1zIzmZEciQECah',
      values.imageFiles[0],
      undefined,
    );
  });

  it('passes google drive archive details when original testing uploads are available', async () => {
    const originalFile = new File(['original-image'], 'front-original.jpg', { type: 'image/jpeg' });
    const processedFile = new File(['processed-image'], 'front-processed.jpg', { type: 'image/jpeg' });
    const values: TestingFormValues = {
      ...createTestingFormDefaults(),
      sku: 'SKU-101',
      make: 'McIntosh',
      model: 'MC240',
      componentType: 'Amplifier',
      audiogonRating: '8/10',
      testingNotes: 'Bench tested.',
      testingTimeMinutes: '20',
      testingDate: '2026-04-05',
      imageFiles: [processedFile],
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Testing In Progress',
    }));
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));
    vi.mocked(uploadConfiguredAttachment).mockResolvedValue({
      uploaded: false,
      archived: true,
      archive: {
        folderId: 'folder-1',
        original: {
          id: 'file-original',
          filename: 'testing-original.jpg',
          url: '/api/media/used-gear-workflow/uc?export=view&id=file-original',
        },
        processed: {
          id: 'file-processed',
          filename: 'testing-processed.jpg',
          url: '/api/media/used-gear-workflow/uc?export=view&id=file-processed',
        },
      },
    });

    await submitTestingForm(values, 'recTesting123', {
      recordSource: 'used-gear-workflow',
      imageUploadAssets: [{ originalFile, uploadFile: processedFile }],
    });

    expect(uploadConfiguredAttachment).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recTesting123',
      'fld1zIzmZEciQECah',
      processedFile,
      {
        archiveOnly: true,
        driveArchive: {
          stage: 'testing',
          originalFile,
        },
      },
    );
  });

  it('preserves an existing customized item title during testing updates', async () => {
    const values: TestingFormValues = {
      ...createTestingFormDefaults(),
      sku: '11760',
      make: 'MIT',
      model: 'MITerminator 2',
      componentType: 'Audio Cable',
      testingNotes: 'Functions as intended.',
      testingDate: '2026-09-30',
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Testing In Progress',
      'Item Title': 'MIT MITerminator 2 - Stereo Pair - 20 Ft - RCA',
    }));
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));

    await submitTestingForm(values, 'rec80PvzDUjwvL79Q', {
      recordSource: 'used-gear-workflow',
    });

    expect(updateConfiguredRecord).toHaveBeenCalledWith(
      'used-gear-workflow',
      'rec80PvzDUjwvL79Q',
      expect.objectContaining({
        'Item Title': 'MIT MITerminator 2 - Stereo Pair - 20 Ft - RCA',
      }),
      { typecast: true },
    );
  });

  it('stores processed Drive URLs in workflow image metadata for archive-only testing uploads', async () => {
    const originalFile = new File(['original-image'], 'testing-original.jpg', { type: 'image/jpeg' });
    const processedFile = new File(['processed-image'], 'testing-processed.jpg', { type: 'image/jpeg' });
    const values: TestingFormValues = {
      ...createTestingFormDefaults(),
      sku: 'SKU-104',
      make: 'McIntosh',
      model: 'MC240',
      componentType: 'Amplifier',
      audiogonRating: '8/10',
      testingNotes: 'Bench tested.',
      testingTimeMinutes: '20',
      testingDate: '2026-04-05',
      imageFiles: [processedFile],
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Testing In Progress',
    }));
    vi.mocked(updateConfiguredRecord)
      .mockResolvedValueOnce(buildRecord({}))
      .mockResolvedValueOnce(buildRecord({}));
    vi.mocked(uploadConfiguredAttachment).mockResolvedValue({
      uploaded: false,
      archived: true,
      archive: {
        folderId: 'folder-1',
        original: {
          id: 'file-original',
          filename: 'testing-original.jpg',
          url: '/api/media/used-gear-workflow/uc?export=view&id=file-original',
        },
        processed: {
          id: 'file-processed',
          filename: 'testing-processed.jpg',
          url: '/api/media/used-gear-workflow/uc?export=view&id=file-processed',
        },
      },
    });

    await submitTestingForm(values, 'recTesting123', {
      recordSource: 'used-gear-workflow',
      imageUploadAssets: [{ originalFile, uploadFile: processedFile }],
    });

    const metadataPayload = vi.mocked(updateConfiguredRecord).mock.calls[1]?.[2] as Record<string, unknown>;
    expect(vi.mocked(updateConfiguredRecord).mock.calls[1]?.[0]).toBe('used-gear-workflow');
    expect(vi.mocked(updateConfiguredRecord).mock.calls[1]?.[1]).toBe('recTesting123');
    expect(vi.mocked(updateConfiguredRecord).mock.calls[1]?.[3]).toEqual({ typecast: true });
    expect(JSON.parse(String(metadataPayload['Workflow Image Metadata JSON']))).toEqual([
      {
        attachmentId: 'file-processed',
        url: '/api/media/used-gear-workflow/uc?export=view&id=file-processed',
        filename: 'testing-processed.jpg',
        alt: '',
        sortOrder: 1,
        sourceStage: 'testing',
        includedInListing: true,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    ]);
  });

  it('keeps the image role and alt text when the archive renames the uploaded file', async () => {
    const originalFile = new File(['original-image'], 'front.jpg', { type: 'image/jpeg' });
    const processedFile = new File(['processed-image'], 'front.jpg', { type: 'image/jpeg' });
    const values: TestingFormValues = {
      ...createTestingFormDefaults(),
      sku: 'SKU-105',
      make: 'McIntosh',
      model: 'MC240',
      componentType: 'Amplifier',
      audiogonRating: '8/10',
      testingNotes: 'Bench tested.',
      testingTimeMinutes: '20',
      testingDate: '2026-04-05',
      imageFiles: [processedFile],
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({ 'Workflow Status': 'Testing In Progress' }));
    vi.mocked(updateConfiguredRecord)
      .mockResolvedValueOnce(buildRecord({}))
      .mockResolvedValueOnce(buildRecord({}));
    vi.mocked(uploadConfiguredAttachment).mockResolvedValue({
      uploaded: false,
      archived: true,
      archive: {
        folderId: 'folder-1',
        original: { id: 'o', filename: 'testing--front--original.jpg', url: '/api/media/o' },
        processed: { id: 'p', filename: 'testing--front.jpg', url: '/api/media/p' },
      },
    });

    await submitTestingForm(values, 'recTesting123', {
      recordSource: 'used-gear-workflow',
      imageUploadAssets: [{ originalFile, uploadFile: processedFile, imageRole: 'front', altText: 'Front panel' }],
    });

    const metadataPayload = vi.mocked(updateConfiguredRecord).mock.calls[1]?.[2] as Record<string, unknown>;
    expect(JSON.parse(String(metadataPayload['Workflow Image Metadata JSON']))).toEqual([
      expect.objectContaining({ filename: 'testing--front.jpg', imageRole: 'front', alt: 'Front panel' }),
    ]);
  });

  it('rejects testing updates when no workflow record id is provided', async () => {
    const values: TestingFormValues = {
      sku: 'SKU-100',
      arrivalDate: '',
      acquiredFrom: '',
      make: 'McIntosh',
      model: 'MC275',
      componentType: 'Amplifier',
      cost: '',
      inventoryNotes: '',
      serialNumber: '',
      voltage: '',
      audiogonRating: '',
      cosmeticConditionNotes: '',
      originalBox: '',
      manual: '',
      remote: '',
      powerCable: '',
      additionalItems: '',
      storageLocation: '',
      shippingWeight: '',
      shippingDims: '',
      shippingMethod: '',
      imageFiles: [],
      testingNotes: '',
      testingTimeMinutes: '',
      serviceNotes: '',
      serviceTimeMinutes: '',
      testingDate: '2026-04-05',
      status: 'Tested',
    };

    await expect(submitTestingForm(values)).rejects.toThrow('Unable to update the Testing fields for this workflow item.');
    expect(updateConfiguredRecord).not.toHaveBeenCalled();
  });

  it('updates the workflow source when the testing form is opened from an operational row', async () => {
    const values: TestingFormValues = {
      sku: 'SKU-200',
      arrivalDate: '',
      acquiredFrom: '',
      make: 'Accuphase',
      model: 'P-300',
      componentType: 'Amplifier',
      cost: '',
      inventoryNotes: '',
      serialNumber: '',
      voltage: '',
      audiogonRating: '',
      cosmeticConditionNotes: '',
      originalBox: '',
      manual: '',
      remote: '',
      powerCable: '',
      additionalItems: '',
      storageLocation: '',
      shippingWeight: '',
      shippingDims: '',
      shippingMethod: '',
      imageFiles: [new File(['image'], 'front.jpg', { type: 'image/jpeg' })],
      testingNotes: 'Verified power-on.',
      testingTimeMinutes: '15',
      serviceNotes: '',
      serviceTimeMinutes: '',
      testingDate: '2026-05-06',
      status: 'Tested',
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue({
      id: 'recWorkflow123',
      createdTime: '2026-05-05T12:00:00.000Z',
      fields: {
        'Workflow Status': 'Testing In Progress',
        'Photography Signed At': '2026-05-05T09:00:00.000Z',
        'Photography Signed By': 'Phoebe Photographer',
      },
    });
    vi.mocked(updateConfiguredRecord).mockResolvedValue({
      id: 'recWorkflow123',
      createdTime: '2026-05-05T12:00:00.000Z',
      fields: {},
    });

    await submitTestingForm(values, 'recWorkflow123', {
      recordSource: 'used-gear-workflow',
      workflowStatus: 'Photography In Progress',
    });

    expect(updateConfiguredRecord).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recWorkflow123',
      expect.objectContaining({
        'Workflow Status': 'Photography In Progress',
      }),
      { typecast: true },
    );
    expect(uploadConfiguredAttachment).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recWorkflow123',
      'fld1zIzmZEciQECah',
      values.imageFiles[0],
      undefined,
    );
  });

  it('moves workflow-owned rows into photography; the server stamps the testing signoff', async () => {
    const values: TestingFormValues = {
      sku: 'SKU-202',
      arrivalDate: '',
      acquiredFrom: '',
      make: 'Accuphase',
      model: 'P-300',
      componentType: 'Amplifier',
      cost: '',
      inventoryNotes: '',
      serialNumber: '',
      voltage: '',
      audiogonRating: '',
      cosmeticConditionNotes: '',
      originalBox: '',
      manual: '',
      remote: '',
      powerCable: '',
      additionalItems: '',
      storageLocation: '',
      shippingWeight: '',
      shippingDims: '',
      shippingMethod: '',
      imageFiles: [],
      testingNotes: 'Verified power-on.',
      testingTimeMinutes: '15',
      serviceNotes: '',
      serviceTimeMinutes: '',
      testingDate: '2026-05-06',
      status: 'Tested',
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue({
      id: 'recWorkflow202',
      createdTime: '2026-05-05T12:00:00.000Z',
      fields: {
        'Workflow Status': 'Testing In Progress',
      },
    });
    vi.mocked(updateConfiguredRecord).mockResolvedValue({
      id: 'recWorkflow202',
      createdTime: '2026-05-05T12:00:00.000Z',
      fields: {},
    });

    await submitTestingForm(values, 'recWorkflow202', {
      recordSource: 'used-gear-workflow',
      workflowStatus: 'Photography In Progress',
    });

    expect(updateConfiguredRecord).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recWorkflow202',
      expect.objectContaining({
        'Workflow Status': 'Photography In Progress',
      }),
      { typecast: true },
    );
  });

  it('saves testing changes without a status move or signoff when no status is chosen', async () => {
    const values: TestingFormValues = {
      sku: 'SKU-203',
      arrivalDate: '',
      acquiredFrom: '',
      make: 'Accuphase',
      model: 'P-300',
      componentType: 'Amplifier',
      cost: '',
      inventoryNotes: '',
      serialNumber: '',
      voltage: '',
      audiogonRating: '',
      cosmeticConditionNotes: '',
      originalBox: '',
      manual: '',
      remote: '',
      powerCable: '',
      additionalItems: '',
      storageLocation: '',
      shippingWeight: '',
      shippingDims: '',
      shippingMethod: '',
      imageFiles: [],
      testingNotes: 'Verified power-on.',
      testingTimeMinutes: '15',
      serviceNotes: '',
      serviceTimeMinutes: '',
      testingDate: '2026-05-06',
      status: 'Needs Review',
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue({
      id: 'recWorkflow203',
      createdTime: '2026-05-05T12:00:00.000Z',
      fields: {
        'Workflow Status': 'Testing In Progress',
      },
    });
    vi.mocked(updateConfiguredRecord).mockResolvedValue({
      id: 'recWorkflow203',
      createdTime: '2026-05-05T12:00:00.000Z',
      fields: {},
    });

    await submitTestingForm(values, 'recWorkflow203', { recordSource: 'used-gear-workflow' });

    expect(updateConfiguredRecord).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recWorkflow203',
      expect.objectContaining({
        Status: 'Tested',
      }),
      { typecast: true },
    );

    const submittedFields = vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2] ?? {};
    expect(submittedFields).not.toHaveProperty('Testing Signed At');
    expect(submittedFields).not.toHaveProperty('Testing Signed By');
    expect(submittedFields).not.toHaveProperty('Workflow Status');
    expect(submittedFields).not.toHaveProperty('Awaiting Pre-Listing Review At');
  });

  it('persists workflow image metadata when it is provided by the Testing form', async () => {
    const values: TestingFormValues = {
      sku: 'SKU-201',
      arrivalDate: '',
      acquiredFrom: '',
      make: 'Accuphase',
      model: 'P-300',
      componentType: 'Amplifier',
      cost: '',
      inventoryNotes: '',
      serialNumber: '',
      voltage: '',
      audiogonRating: '',
      cosmeticConditionNotes: '',
      originalBox: '',
      manual: '',
      remote: '',
      powerCable: '',
      additionalItems: '',
      storageLocation: '',
      shippingWeight: '',
      shippingDims: '',
      shippingMethod: '',
      imageFiles: [],
      testingNotes: 'Verified power-on.',
      testingTimeMinutes: '15',
      serviceNotes: '',
      serviceTimeMinutes: '',
      testingDate: '2026-05-06',
      status: 'Tested',
    };

    vi.mocked(updateConfiguredRecord)
      .mockResolvedValue({
        id: 'recWorkflow123',
        createdTime: '2026-05-05T12:00:00.000Z',
        fields: {},
      });
    vi.mocked(getConfiguredRecord)
      .mockResolvedValue(buildRecord({
        'Workflow Status': 'Testing In Progress',
      }));

    await submitTestingForm(values, 'recWorkflow123', {
      recordSource: 'used-gear-workflow',
      imageMetadata: [
        {
          attachmentId: 'att-5',
          url: '/api/media/used-gear-workflow/testing.jpg',
          filename: 'testing.jpg',
          alt: 'Bench setup overview',
          sortOrder: 1,
          sourceStage: 'testing',
          includedInListing: false,
        },
      ],
    });

    expect(updateConfiguredRecord).toHaveBeenNthCalledWith(
      1,
      'used-gear-workflow',
      'recWorkflow123',
      expect.objectContaining({
        'Workflow Image Metadata JSON': JSON.stringify([
          {
            attachmentId: 'att-5',
            url: '/api/media/used-gear-workflow/testing.jpg',
            filename: 'testing.jpg',
            alt: 'Bench setup overview',
            sortOrder: 1,
            sourceStage: 'testing',
            includedInListing: false,
          },
        ]),
      }),
      { typecast: true },
    );
  });

  it('reports image-save failure instead of silently dropping metadata when the Airtable field is unavailable', async () => {
    const values: TestingFormValues = {
      sku: 'SKU-202',
      arrivalDate: '',
      acquiredFrom: '',
      make: 'Accuphase',
      model: 'P-300',
      componentType: 'Amplifier',
      cost: '',
      inventoryNotes: '',
      serialNumber: '',
      voltage: '',
      audiogonRating: '',
      cosmeticConditionNotes: '',
      originalBox: '',
      manual: '',
      remote: '',
      powerCable: '',
      additionalItems: '',
      storageLocation: '',
      shippingWeight: '',
      shippingDims: '',
      shippingMethod: '',
      imageFiles: [],
      testingNotes: 'Verified power-on.',
      testingTimeMinutes: '15',
      serviceNotes: '',
      serviceTimeMinutes: '',
      testingDate: '2026-05-06',
      status: 'Tested',
    };

    vi.mocked(updateConfiguredRecord)
      .mockRejectedValueOnce(new Error('Unknown field name: "Workflow Image Metadata JSON"'));
    vi.mocked(getConfiguredRecord)
      .mockResolvedValue(buildRecord({
        'Workflow Status': 'Testing In Progress',
      }));

    await expect(submitTestingForm(values, 'recWorkflow123', {
      recordSource: 'used-gear-workflow',
      imageMetadata: [
        {
          attachmentId: 'att-6',
          url: '/api/media/used-gear-workflow/testing.jpg',
          filename: 'testing.jpg',
          alt: 'Bench setup overview',
          sortOrder: 1,
          sourceStage: 'testing',
          includedInListing: false,
        },
      ],
    })).rejects.toThrow('Unable to update the Testing fields');
    const updateConfiguredRecordMock = vi.mocked(updateConfiguredRecord);

    expect(updateConfiguredRecordMock).toHaveBeenCalledTimes(1);
  });

  it('loads only testing-stage saved attachments into the testing context while preserving combined metadata', async () => {
    vi.mocked(getConfiguredRecord).mockImplementation(async (source) => {
      if (source === 'used-gear-workflow') {
        return buildRecord({
          'Workflow Status': 'Testing In Progress',
          SKU: 'SKU-102',
          Make: 'McIntosh',
          Model: 'MC240',
          'Component Type': ['Amplifier'],
          Status: 'Tested',
          Images: [
            { id: 'att-testing', url: '/api/media/used-gear-workflow/testing.jpg', filename: 'testing.jpg' },
            { id: 'att-photo', url: '/api/media/used-gear-workflow/photo.jpg', filename: 'photo.jpg' },
          ],
          'Workflow Image Metadata JSON': JSON.stringify([
            {
              attachmentId: 'att-intake',
              url: '/api/media/used-gear-workflow/intake.jpg',
              filename: 'intake.jpg',
              alt: 'Customer intake overview',
              sortOrder: 0,
              sourceStage: 'intake',
              includedInListing: false,
            },
            {
              attachmentId: 'att-testing',
              url: '/api/media/used-gear-workflow/testing.jpg',
              filename: 'testing.jpg',
              alt: 'Bench view',
              sortOrder: 1,
              sourceStage: 'testing',
              includedInListing: false,
            },
            {
              attachmentId: 'att-photo',
              url: '/api/media/used-gear-workflow/photo.jpg',
              filename: 'photo.jpg',
              alt: 'Final hero',
              sortOrder: 2,
              sourceStage: 'photos',
              includedInListing: true,
            },
          ]),
        });
      }

      throw new Error('inventory fallback should not be used in this test');
    });

    const result = await loadTestingFormValues('recTestingStage');

    expect(result.stageContext.existingAttachments).toEqual([
      { id: 'att-testing', url: '/api/media/used-gear-workflow/testing.jpg', filename: 'testing.jpg' },
    ]);
    expect(result.stageContext.referenceAttachments).toEqual([
      { id: 'att-intake', url: '/api/media/used-gear-workflow/intake.jpg', filename: 'intake.jpg' },
    ]);
    expect(result.stageContext.imageMetadata).toHaveLength(3);
    expect([...new Set(result.stageContext.imageMetadata.map((record) => record.sourceStage))].sort()).toEqual(['intake', 'photos', 'testing']);
  });

  it('preserves testing image metadata that is missing from the current Airtable attachment response', async () => {
    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Testing In Progress',
      SKU: 'SKU-106',
      Make: 'McIntosh',
      Model: 'MC240',
      'Component Type': ['Amplifier'],
      Status: 'Tested',
      Images: [
        { id: 'att-current', url: '/api/media/used-gear-workflow/current.jpg', filename: 'testing-current.jpg' },
      ],
      'Workflow Image Metadata JSON': JSON.stringify([
        {
          attachmentId: 'att-current',
          url: '/api/media/used-gear-workflow/current.jpg',
          filename: 'testing-current.jpg',
          alt: 'Current bench view',
          sortOrder: 1,
          sourceStage: 'testing',
          includedInListing: true,
        },
        {
          attachmentId: 'att-missing',
          url: '/api/media/used-gear-workflow/missing.jpg',
          filename: 'testing-missing.jpg',
          alt: 'Saved detail image',
          sortOrder: 2,
          sourceStage: 'testing',
          includedInListing: true,
        },
      ]),
    }));

    const result = await loadTestingFormValues('recTestingWithMissingAttachment');

    expect(result.stageContext.imageMetadata).toEqual(expect.arrayContaining([
      expect.objectContaining({ attachmentId: 'att-current', filename: 'testing-current.jpg' }),
      expect.objectContaining({ attachmentId: 'att-missing', filename: 'testing-missing.jpg' }),
    ]));
    expect(result.stageContext.imageMetadata).toHaveLength(2);
  });

  it('falls back to metadata-backed testing attachments when workflow records have no Airtable image attachments', async () => {
    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Testing In Progress',
      SKU: 'SKU-105',
      Make: 'McIntosh',
      Model: 'MC240',
      'Component Type': ['Amplifier'],
      Status: 'Tested',
      Images: [],
      'Workflow Image Metadata JSON': JSON.stringify([
        {
          attachmentId: 'file-processed',
          url: '/api/media/used-gear-workflow/uc?export=view&id=file-processed',
          filename: 'testing-processed.jpg',
          alt: 'Bench overview',
          sortOrder: 1,
          sourceStage: 'testing',
          includedInListing: true,
        },
      ]),
    }));

    const result = await loadTestingFormValues('recTestingMetadataOnly');

    expect(result.stageContext.existingAttachments).toEqual([
      {
        id: 'file-processed',
        url: '/api/media/used-gear-workflow/uc?export=view&id=file-processed',
        filename: 'testing-processed.jpg',
      },
    ]);
    expect(result.stageContext.referenceAttachments).toEqual([]);
    expect(result.stageContext.imageMetadata).toEqual([
      expect.objectContaining({
        attachmentId: 'file-processed',
        url: '/api/media/used-gear-workflow/uc?export=view&id=file-processed',
        filename: 'testing-processed.jpg',
        sourceStage: 'testing',
      }),
    ]);
  });
});
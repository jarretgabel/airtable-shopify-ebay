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
  resolveCurrentActorName: vi.fn(() => 'Phoebe Photographer'),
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
import { loadPhotosFormValues, submitPhotosForm } from '@/services/photosForm';
import { createPhotosFormDefaults, type PhotosFormValues } from '@/components/tabs/photos/photosFormSchema';

function buildRecord(fields: Record<string, unknown>): ListingRecord {
  return {
    id: 'recPhotos123',
    createdTime: '2026-05-05T12:00:00.000Z',
    fields,
  };
}

describe('photosForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(uploadConfiguredAttachment).mockResolvedValue({ uploaded: true });
  });

  it('loads the canonical photo library unchanged when unrelated archival attachments exist', async () => {
    const metadata = [
      {
        attachmentId: 'drive-photo', url: '/api/media/used-gear-workflow/uc?id=drive-photo',
        filename: 'bel-canto-pre-1-front-angle.jpg', alt: 'Bel Canto PRe1 preamplifier front angle',
        sortOrder: 1, sourceStage: 'photos', includedInListing: true,
        ebayHostedImageCache: { url: 'https://i.ebayimg.com/front.jpg', sha256: 'a'.repeat(64) },
      },
      {
        attachmentId: 'drive-intake', url: '/api/media/used-gear-workflow/uc?id=drive-intake',
        filename: 'bel-canto-pre-1-intake.jpg', alt: 'Bel Canto PRe1 preamplifier arrival reference',
        sortOrder: 2, sourceStage: 'intake', includedInListing: false,
      },
      {
        attachmentId: 'drive-photo-rear', url: '/api/media/used-gear-workflow/uc?id=drive-photo-rear',
        filename: 'bel-canto-pre-1-rear-panel.jpg', alt: 'Bel Canto PRe1 preamplifier rear panel',
        sortOrder: 3, sourceStage: 'photos', includedInListing: false,
      },
    ];
    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      SKU: '11750',
      'Workflow Status': 'Photography In Progress',
      Images: [{ id: 'old-seed', url: 'https://v5.airtableusercontent.com/sample.jpg', filename: 'photos--11750-sample-processed.jpg' }],
      'Workflow Image Metadata JSON': JSON.stringify(metadata),
    }));

    const result = await loadPhotosFormValues('recPhotos123');

    expect(result.stageContext.imageMetadata).toEqual(metadata.map((image) => ({
      ...image, createdAt: undefined, updatedAt: undefined,
    })));
    expect(result.stageContext.existingAttachments).toEqual([
      { id: 'drive-photo', url: metadata[0].url, filename: metadata[0].filename },
      { id: 'drive-photo-rear', url: metadata[2].url, filename: metadata[2].filename },
    ]);
    expect(updateConfiguredRecord).not.toHaveBeenCalled();
  });

  it('loads Photos values from the authoritative operational row and separates customer reference notes', async () => {
    vi.mocked(getConfiguredRecord).mockImplementation(async (source) => {
      if (source === 'used-gear-workflow') {
        return buildRecord({
          'Workflow Status': 'Testing In Progress',
          SKU: 'SKU-300',
          Make: 'Marantz',
          Model: '2270',
          'Component Type': ['Receiver'],
          'Original Box': ['No'],
          Manual: ['Included'],
          Remote: ['No'],
          'Power Cable': ['Included'],
          'Additional Items': 'Replacement feet',
          'Storage Location': 'Bin 6',
          'Audiogon Rating': ['7/10'],
          Cost: 1250,
          'Testing Cosmetic Notes': 'Moderate test-stage wear.',
          'Photography Cosmetic Notes': 'Moderate photo-stage wear.',
          "Photo'd": '2026-05-04T00:00:00.000Z',
          Status: "Photo'd",
          'Customer Cosmetic Notes': 'Seller flagged scratches on the top cover.',
          'Customer Functional Notes': 'Tuner lamp flickers intermittently.',
          'Customer Inclusion Notes': 'Manual and power cord included.',
          'Inventory Notes': 'Keep reflection under control on the top cover.',
          'Testing Notes': 'Receiver passed tuner and phono checks.',
          Images: [
            { id: 'att-1', url: '/api/media/used-gear-workflow/hero.jpg', filename: 'hero.jpg' },
          ],
          'Workflow Image Metadata JSON': JSON.stringify([
            {
              attachmentId: 'att-1',
              url: '/api/media/used-gear-workflow/hero.jpg',
              filename: 'hero.jpg',
              alt: 'Hero angle',
              sortOrder: 1,
              sourceStage: 'photos',
              includedInListing: true,
            },
          ]),
        });
      }

      throw new Error('inventory fallback should not be used in this test');
    });

    const result = await loadPhotosFormValues('recPhotos123');

    expect(result).toEqual({
      source: 'used-gear-workflow',
      itemTitle: 'Marantz 2270',
      workflowStatus: 'Testing In Progress',
      customerReference: {
        cosmeticNotes: 'Seller flagged scratches on the top cover.',
        functionalNotes: 'Tuner lamp flickers intermittently.',
        inclusionNotes: 'Manual and power cord included.',
      },
      stageContext: {
        inventoryNotes: 'Keep reflection under control on the top cover.',
        testingNotes: 'Receiver passed tuner and phono checks.',
        testingCosmeticNotes: 'Moderate test-stage wear.',
        existingAttachments: [
          { id: 'att-1', url: '/api/media/used-gear-workflow/hero.jpg', filename: 'hero.jpg' },
        ],
        intakeReferenceAttachments: [],
        testingReferenceAttachments: [],
        imageMetadata: [
          {
            attachmentId: 'att-1',
            url: '/api/media/used-gear-workflow/hero.jpg',
            filename: 'hero.jpg',
            alt: 'Hero angle',
            sortOrder: 1,
            sourceStage: 'photos',
            includedInListing: true,
            createdAt: undefined,
            updatedAt: undefined,
          },
        ],
      },
      values: {
        cost: '1250',
        sku: 'SKU-300',
        make: 'Marantz',
        model: '2270',
        componentType: 'Receiver',
        originalBox: 'No',
        manual: 'Included',
        remote: 'No',
        powerCable: 'Included',
        additionalItems: 'Replacement feet',
        storageLocation: 'Bin 6',
        cosmeticConditionNotes: 'Moderate photo-stage wear.',
        imageFiles: [],
        photoDate: '2026-05-04',
        status: "Photo'd",
      },
    });
  });

  it('uses only metadata-backed prior-step attachments on the photography snapshot', async () => {
    vi.mocked(getConfiguredRecord).mockImplementation(async (source) => {
      if (source === 'used-gear-workflow') {
        return buildRecord({
          'Workflow Status': 'Photography In Progress',
          Price: '1499.99',
          SKU: 'SKU-301',
          Make: 'Audio Research',
          Model: 'SP-9',
          'Component Type': ['Preamp'],
          Status: "Photo'd",
          Images: [
            { id: 'att-intake', url: '/api/media/used-gear-workflow/intake.jpg', filename: 'intake.jpg' },
            { id: 'att-testing', url: '/api/media/used-gear-workflow/testing.jpg', filename: 'testing.jpg' },
            { id: 'att-photo', url: '/api/media/used-gear-workflow/photo.jpg', filename: 'photo.jpg' },
          ],
          'Workflow Image Metadata JSON': JSON.stringify([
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

    const result = await loadPhotosFormValues('recPhotosSample');

    expect(result.values.cost).toBe('1499.99');

    expect(result.stageContext.existingAttachments).toEqual([
      { id: 'att-photo', url: '/api/media/used-gear-workflow/photo.jpg', filename: 'photo.jpg' },
    ]);
    expect(result.stageContext.intakeReferenceAttachments).toEqual([]);
    expect(result.stageContext.testingReferenceAttachments).toEqual([
      { id: 'att-testing', url: '/api/media/used-gear-workflow/testing.jpg', filename: 'testing.jpg' },
    ]);
  });

  it('saves photo changes and moves the item to Awaiting Pre-Listing Review in one save', async () => {
    const values: PhotosFormValues = {
      sku: 'SKU-300',
      make: 'Marantz',
      model: '2270',
      componentType: 'Receiver',
      originalBox: 'No',
      manual: 'Included',
      remote: 'No',
      powerCable: 'Included',
      additionalItems: 'Replacement feet',
      storageLocation: '',
      cosmeticConditionNotes: 'Fresh photography notes.',
      imageFiles: [new File(['image'], 'hero.jpg', { type: 'image/jpeg' })],
      photoDate: '2026-05-04',
      status: "Photo'd",
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Photography In Progress',
      'Testing Signed At': '2026-05-04T11:00:00.000Z',
      'Testing Signed By': 'Taylor Reviewer',
      'Item Title': 'Marantz 2270 Receiver, Restored',
      Make: 'Marantz',
      Model: '2270',
    }));
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));

    const result = await submitPhotosForm(values, 'recPhotos123', { recordSource: 'used-gear-workflow', workflowStatus: 'Awaiting Pre-Listing Review' });

    expect(result).toEqual({
      recordId: 'recPhotos123',
      sku: 'SKU-300',
      action: 'updated',
    });
    expect(createConfiguredRecord).not.toHaveBeenCalled();
    expect(updateConfiguredRecord).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recPhotos123',
      expect.objectContaining({
        'Workflow Status': 'Awaiting Pre-Listing Review',
        'Awaiting Pre-Listing Review At': expect.any(String),
        'Item Title': 'Marantz 2270 Receiver, Restored',
      }),
      { typecast: true },
    );
    expect(uploadConfiguredAttachment).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recPhotos123',
      'fld1zIzmZEciQECah',
      values.imageFiles[0],
      undefined,
    );
  });

  it('never writes Audiogon Rating from photography, even when the value differs from the record', async () => {
    const values: PhotosFormValues = {
      ...createPhotosFormDefaults(),
      sku: 'SKU-302',
      make: 'Marantz',
      model: '2230',
      componentType: 'Receiver',
      photoDate: '2026-05-04',
      status: "Photo'd",
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Photography In Progress',
      'Audiogon Rating': '8/10',
    }));
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));

    await submitPhotosForm(values, 'recPhotos123', { recordSource: 'used-gear-workflow' });

    const writtenFields = vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2] ?? {};
    expect(writtenFields).not.toHaveProperty('Audiogon Rating');
  });

  it('writes Storage Location from photography and clears it when emptied', async () => {
    const values: PhotosFormValues = {
      ...createPhotosFormDefaults(),
      sku: 'SKU-303',
      make: 'Marantz',
      model: '2230',
      componentType: 'Receiver',
      photoDate: '2026-05-04',
      status: "Photo'd",
    };
    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({ 'Workflow Status': 'Photography In Progress', 'Storage Location': 'Bin 6' }));
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));

    await submitPhotosForm({ ...values, storageLocation: ' Palette 3 ' }, 'recPhotos123', { recordSource: 'used-gear-workflow' });
    await submitPhotosForm({ ...values, storageLocation: '' }, 'recPhotos123', { recordSource: 'used-gear-workflow' });

    expect(vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2]).toMatchObject({ 'Storage Location': 'Palette 3' });
    expect(vi.mocked(updateConfiguredRecord).mock.calls[1]?.[2]).toMatchObject({ 'Storage Location': null });
  });

  it('passes google drive archive details when original photo uploads are available', async () => {
    const originalFile = new File(['original-image'], 'hero-original.jpg', { type: 'image/jpeg' });
    const processedFile = new File(['processed-image'], 'hero-processed.jpg', { type: 'image/jpeg' });
    const values: PhotosFormValues = {
      ...createPhotosFormDefaults(),
      sku: 'SKU-301',
      make: 'Marantz',
      model: '2325',
      componentType: 'Receiver',
      photoDate: '2026-05-04',
      imageFiles: [processedFile],
      originalBox: 'No',
      manual: 'Included',
      remote: 'No',
      powerCable: 'Included',
      status: "Photo'd",
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Photography In Progress',
      'Testing Signed At': '2026-05-04T11:00:00.000Z',
    }));
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));
    vi.mocked(uploadConfiguredAttachment).mockResolvedValue({
      uploaded: false,
      archived: true,
      archive: {
        folderId: 'folder-1',
        original: {
          id: 'file-original',
          filename: 'photos-original.jpg',
          url: '/api/media/used-gear-workflow/uc?export=view&id=file-original',
        },
        processed: {
          id: 'file-processed',
          filename: 'photos-processed.jpg',
          url: '/api/media/used-gear-workflow/uc?export=view&id=file-processed',
        },
      },
    });

    await submitPhotosForm(values, 'recPhotos123', {
      recordSource: 'used-gear-workflow',
      imageUploadAssets: [{ originalFile, uploadFile: processedFile }],
    });

    expect(uploadConfiguredAttachment).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recPhotos123',
      'fld1zIzmZEciQECah',
      processedFile,
      {
        archiveOnly: true,
        driveArchive: {
          stage: 'photos',
          originalFile,
        },
      },
    );
  });

  it('stores processed Drive URLs in workflow image metadata for archive-only photo uploads', async () => {
    const originalFile = new File(['original-image'], 'photos-original.jpg', { type: 'image/jpeg' });
    const processedFile = new File(['processed-image'], 'photos-processed.jpg', { type: 'image/jpeg' });
    const values: PhotosFormValues = {
      ...createPhotosFormDefaults(),
      sku: 'SKU-303',
      make: 'Marantz',
      model: '2325',
      componentType: 'Receiver',
      photoDate: '2026-05-04',
      imageFiles: [processedFile],
      originalBox: 'No',
      manual: 'Included',
      remote: 'No',
      powerCable: 'Included',
      status: "Photo'd",
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Photography In Progress',
      'Testing Signed At': '2026-05-04T11:00:00.000Z',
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
          filename: 'photos-original.jpg',
          url: '/api/media/used-gear-workflow/uc?export=view&id=file-original',
        },
        processed: {
          id: 'file-processed',
          filename: 'photos-processed.jpg',
          url: '/api/media/used-gear-workflow/uc?export=view&id=file-processed',
        },
      },
    });

    await submitPhotosForm(values, 'recPhotos123', {
      recordSource: 'used-gear-workflow',
      imageUploadAssets: [{ originalFile, uploadFile: processedFile }],
    });

    const metadataPayload = vi.mocked(updateConfiguredRecord).mock.calls[1]?.[2] as Record<string, unknown>;
    expect(vi.mocked(updateConfiguredRecord).mock.calls[1]?.[0]).toBe('used-gear-workflow');
    expect(vi.mocked(updateConfiguredRecord).mock.calls[1]?.[1]).toBe('recPhotos123');
    expect(vi.mocked(updateConfiguredRecord).mock.calls[1]?.[3]).toEqual({ typecast: true });
    expect(JSON.parse(String(metadataPayload['Workflow Image Metadata JSON']))).toEqual([
      {
        attachmentId: 'file-processed',
        url: '/api/media/used-gear-workflow/uc?export=view&id=file-processed',
        filename: 'photos-processed.jpg',
        alt: '',
        sortOrder: 1,
        sourceStage: 'photos',
        includedInListing: true,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    ]);
  });

  it('moves an item that is still in Testing without blocking, keeping an existing pre-listing entry time', async () => {
    const values: PhotosFormValues = {
      sku: 'SKU-302',
      make: 'Marantz',
      model: '2238B',
      componentType: 'Receiver',
      originalBox: 'No',
      manual: 'Included',
      remote: 'No',
      powerCable: 'Included',
      additionalItems: '',
      storageLocation: '',
      cosmeticConditionNotes: 'Fresh photography notes.',
      imageFiles: [],
      photoDate: '2026-05-04',
      status: "Photo'd",
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Testing In Progress',
      'Awaiting Pre-Listing Review At': '2026-05-01T09:00:00.000Z',
    }));
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));

    await submitPhotosForm(values, 'recPhotos302', { recordSource: 'used-gear-workflow', workflowStatus: 'Awaiting Pre-Listing Review' });

    const submittedFields = vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2] ?? {};
    expect(submittedFields).toMatchObject({ 'Workflow Status': 'Awaiting Pre-Listing Review' });
    expect(submittedFields).not.toHaveProperty('Awaiting Pre-Listing Review At');
  });

  it('persists workflow image metadata when it is provided by the Photos form', async () => {
    const values: PhotosFormValues = {
      sku: 'SKU-301',
      make: 'Marantz',
      model: '2325',
      componentType: 'Receiver',
      originalBox: 'No',
      manual: 'Included',
      remote: 'No',
      powerCable: 'Included',
      additionalItems: '',
      storageLocation: '',
      cosmeticConditionNotes: 'Fresh photography notes.',
      imageFiles: [],
      photoDate: '2026-05-04',
      status: "Photo'd",
    };

    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));
    vi.mocked(getConfiguredRecord)
      .mockResolvedValue(buildRecord({
        'Workflow Status': 'Photography In Progress',
      }));

    await submitPhotosForm(values, 'recPhotos123', {
      recordSource: 'used-gear-workflow',
      workflowStatus: 'Awaiting Pre-Listing Review',
      imageMetadata: [
        {
          attachmentId: 'att-9',
          url: '/api/media/used-gear-workflow/detail.jpg',
          filename: 'detail.jpg',
          alt: 'Top cover detail',
          sortOrder: 1,
          sourceStage: 'photos',
          includedInListing: true,
        },
      ],
    });

    expect(updateConfiguredRecord).toHaveBeenNthCalledWith(
      1,
      'used-gear-workflow',
      'recPhotos123',
      expect.objectContaining({
        'Workflow Image Metadata JSON': JSON.stringify([
          {
            attachmentId: 'att-9',
            url: '/api/media/used-gear-workflow/detail.jpg',
            filename: 'detail.jpg',
            alt: 'Top cover detail',
            sortOrder: 1,
            sourceStage: 'photos',
            includedInListing: true,
          },
        ]),
      }),
      { typecast: true },
    );
  });

  it('reports image-save failure instead of silently dropping metadata when the Airtable field is unavailable', async () => {
    const values: PhotosFormValues = {
      sku: 'SKU-311',
      make: 'Marantz',
      model: '2238B',
      componentType: 'Receiver',
      originalBox: 'No',
      manual: 'Included',
      remote: 'No',
      powerCable: 'Included',
      additionalItems: '',
      storageLocation: '',
      cosmeticConditionNotes: 'Fresh photography notes.',
      imageFiles: [],
      photoDate: '2026-05-04',
      status: "Photo'd",
    };

    vi.mocked(updateConfiguredRecord).mockRejectedValueOnce(new Error('Unknown field name: "Workflow Image Metadata JSON"'));
    vi.mocked(getConfiguredRecord)
      .mockResolvedValue(buildRecord({
        'Workflow Status': 'Photography In Progress',
      }));

    await expect(submitPhotosForm(values, 'recPhotos123', {
      recordSource: 'used-gear-workflow',
      workflowStatus: 'Awaiting Pre-Listing Review',
      imageMetadata: [
        {
          attachmentId: 'att-10',
          url: '/api/media/used-gear-workflow/detail.jpg',
          filename: 'detail.jpg',
          alt: 'Top cover detail',
          sortOrder: 1,
          sourceStage: 'photos',
          includedInListing: true,
        },
      ],
    })).rejects.toThrow('Unable to update the Photos fields');
    const updateConfiguredRecordMock = vi.mocked(updateConfiguredRecord);

    expect(updateConfiguredRecordMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to metadata-backed photo attachments when workflow records have no Airtable image attachments', async () => {
    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Photography In Progress',
      'Testing Signed At': '2026-05-04T11:00:00.000Z',
      SKU: 'SKU-304',
      Make: 'Marantz',
      Model: '2325',
      'Component Type': ['Receiver'],
      Status: "Photo'd",
      Images: [],
      'Workflow Image Metadata JSON': JSON.stringify([
        {
          attachmentId: 'file-processed',
          url: '/api/media/used-gear-workflow/uc?export=view&id=file-processed',
          filename: 'photos-processed.jpg',
          alt: 'Hero angle',
          sortOrder: 1,
          sourceStage: 'photos',
          includedInListing: true,
        },
      ]),
    }));

    const result = await loadPhotosFormValues('recPhotosMetadataOnly');

    expect(result.stageContext.existingAttachments).toEqual([
      {
        id: 'file-processed',
        url: '/api/media/used-gear-workflow/uc?export=view&id=file-processed',
        filename: 'photos-processed.jpg',
      },
    ]);
    expect(result.stageContext.imageMetadata).toEqual([
      expect.objectContaining({
        attachmentId: 'file-processed',
        url: '/api/media/used-gear-workflow/uc?export=view&id=file-processed',
        filename: 'photos-processed.jpg',
        sourceStage: 'photos',
      }),
    ]);
  });

  it('does not stamp workflow photography signoff fields when updating the inventory source directly', async () => {
    const values: PhotosFormValues = {
      sku: 'SKU-310',
      make: 'Marantz',
      model: '1060',
      componentType: 'Amplifier',
      originalBox: 'No',
      manual: 'Included',
      remote: 'No',
      powerCable: 'Included',
      additionalItems: '',
      storageLocation: '',
      cosmeticConditionNotes: 'Minor edge wear.',
      imageFiles: [],
      photoDate: '2026-05-04',
      status: "Photo'd",
    };

    await expect(submitPhotosForm(values, 'recPhotos123')).rejects.toThrow('Unable to update the Photos fields for this workflow item.');
    expect(updateConfiguredRecord).not.toHaveBeenCalled();
  });

  it('saves photo changes without a status move or signoff when no status is chosen', async () => {
    const values: PhotosFormValues = {
      sku: 'SKU-305',
      make: 'Marantz',
      model: '2245',
      componentType: 'Receiver',
      originalBox: 'No',
      manual: 'Included',
      remote: 'No',
      powerCable: 'Included',
      additionalItems: '',
      storageLocation: '',
      cosmeticConditionNotes: 'Saved mid-session.',
      imageFiles: [],
      photoDate: '2026-05-04',
      status: "Photo'd",
    };

    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      'Workflow Status': 'Testing In Progress',
    }));
    vi.mocked(updateConfiguredRecord).mockResolvedValue(buildRecord({}));

    await submitPhotosForm(values, 'recPhotos305', { recordSource: 'used-gear-workflow' });

    expect(updateConfiguredRecord).toHaveBeenCalledWith(
      'used-gear-workflow',
      'recPhotos305',
      expect.not.objectContaining({
        'Photography Signed At': expect.any(String),
      }),
      { typecast: true },
    );
    expect(vi.mocked(updateConfiguredRecord).mock.calls[0]?.[2]).not.toHaveProperty('Workflow Status');
  });

  it('rejects records that are not approved workflow intake items', async () => {
    vi.mocked(getConfiguredRecord).mockResolvedValue(buildRecord({
      SKU: 'SKU-300',
      Make: 'Marantz',
      Model: '2270',
      'Component Type': ['Receiver'],
      'Workflow Status': 'Pending Review',
    }));

    await expect(loadPhotosFormValues('recPhotos123')).rejects.toThrow('Unable to load the selected inventory record into Photos.');
  });

  it('loads only photo-stage saved attachments into the photos context while preserving combined metadata', async () => {
    vi.mocked(getConfiguredRecord).mockImplementation(async (source) => {
      if (source === 'used-gear-workflow') {
        return buildRecord({
          'Workflow Status': 'Photography In Progress',
          SKU: 'SKU-302',
          Make: 'Marantz',
          Model: '250',
          'Component Type': ['Amplifier'],
          Status: "Photo'd",
          Images: [
            { id: 'att-testing', url: '/api/media/used-gear-workflow/testing.jpg', filename: 'testing.jpg' },
            { id: 'att-photo', url: '/api/media/used-gear-workflow/photo.jpg', filename: 'photo.jpg' },
          ],
          'Workflow Image Metadata JSON': JSON.stringify([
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

    const result = await loadPhotosFormValues('recPhotosStage');

    expect(result.stageContext.existingAttachments).toEqual([
      { id: 'att-photo', url: '/api/media/used-gear-workflow/photo.jpg', filename: 'photo.jpg' },
    ]);
    expect(result.stageContext.intakeReferenceAttachments).toEqual([]);
    expect(result.stageContext.testingReferenceAttachments).toEqual([
      { id: 'att-testing', url: '/api/media/used-gear-workflow/testing.jpg', filename: 'testing.jpg' },
    ]);
    expect(result.stageContext.imageMetadata).toHaveLength(2);
    expect(result.stageContext.imageMetadata.map((record) => record.sourceStage)).toEqual(['testing', 'photos']);
  });
});
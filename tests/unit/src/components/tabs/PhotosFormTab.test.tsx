import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PhotosFormTab } from '@/components/tabs/PhotosFormTab';

vi.mock('@/components/tabs/FormImageUploadEditor', () => ({
  FormImageUploadEditor: ({
    onFilesChange,
    onUploadAssetsChange,
    onProcessingStateChange,
    onProcessingSummaryChange,
    afterUploadContent,
    description,
  }: {
    onFilesChange: (files: File[]) => void;
    onUploadAssetsChange?: (assets: Array<{
      originalFile: File;
      uploadFile: File;
      imageRole?: string;
      customImageRole?: string;
      altText?: string;
    }>) => void;
    onProcessingStateChange?: (isProcessing: boolean) => void;
    onProcessingSummaryChange?: (summary: { total: number; processed: number; processing: number; failed: number }) => void;
    afterUploadContent?: React.ReactNode;
    description?: string;
  }) => (
    <div>
      {description ? <p>{description}</p> : null}
      <button
        type="button"
        onClick={() => {
          const originalFile = new File(['original-photo'], 'original-photo.jpg', { type: 'image/jpeg' });
          const processedFile = new File(['processed-photo'], 'processed-photo.jpg', { type: 'image/jpeg' });
          onFilesChange([processedFile]);
          onUploadAssetsChange?.([{
            originalFile,
            uploadFile: processedFile,
            imageRole: 'front',
            altText: 'Sansui 9090DB receiver available at Resolution AV',
          }]);
        }}
      >
        Mock add processed photos
      </button>
      <button
        type="button"
        onClick={() => {
          onProcessingSummaryChange?.({ total: 3, processed: 2, processing: 1, failed: 0 });
          onProcessingStateChange?.(true);
        }}
      >
        Mock photo processing in progress
      </button>
      {afterUploadContent}
    </div>
  ),
}));

const {
  loadPhotosFormOptionSetsMock,
  loadPhotosFormValuesMock,
  submitPhotosFormMock,
} = vi.hoisted(() => ({
  loadPhotosFormOptionSetsMock: vi.fn(),
  loadPhotosFormValuesMock: vi.fn(),
  submitPhotosFormMock: vi.fn(),
}));

vi.mock('@/services/photosForm', async () => {
  const actual = await vi.importActual<typeof import('@/services/photosForm')>('@/services/photosForm');
  return {
    ...actual,
    loadPhotosFormOptionSets: loadPhotosFormOptionSetsMock,
    loadPhotosFormValues: loadPhotosFormValuesMock,
    submitPhotosForm: submitPhotosFormMock,
  };
});

function renderTab(ui: ReactElement) {
  return render(<MemoryRouter initialEntries={['/photography/rec-photo']}>{ui}</MemoryRouter>);
}

function buildNoImageLoad() {
  return {
    source: 'used-gear-workflow',
    customerReference: {
      cosmeticNotes: 'Seller noted cabinet scratches.',
      functionalNotes: '',
      inclusionNotes: 'Manual and power cable included.',
    },
    stageContext: {
      inventoryNotes: 'Capture the serial plate and top cover.',
      testingNotes: 'Passed tuner test.',
      testingCosmeticNotes: 'Light wear on the top cover edges.',
      existingAttachments: [],
      intakeReferenceAttachments: [],
      testingReferenceAttachments: [],
      imageMetadata: [],
    },
    values: {
      cost: '1200',
      sku: 'SKU-400',
      make: 'Sansui',
      model: '9090DB',
      componentType: 'Receiver',
      originalBox: 'No',
      manual: 'Included',
      remote: 'No',
      powerCable: 'Included',
      additionalItems: 'Rack handles',
      audiogonRating: '7/10',
      cosmeticConditionNotes: 'Front panel is strong.',
      imageFiles: [],
      photoDate: '2026-05-07',
      status: "Photo'd",
    },
  };
}

describe('PhotosFormTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadPhotosFormOptionSetsMock.mockResolvedValue({
      Status: ["Photo'd"],
      'Component Type': ['Receiver'],
      'Audiogon Rating': ['7/10'],
      'Original Box': ['No'],
      Manual: ['Included'],
      Remote: ['No'],
      'Power Cable': ['Included'],
    });
    loadPhotosFormValuesMock.mockResolvedValue({
      source: 'used-gear-workflow',
      workflowStatus: 'Photography In Progress',
      customerReference: {
        cosmeticNotes: 'Seller noted cabinet scratches.',
        functionalNotes: '',
        inclusionNotes: 'Manual and power cable included.',
      },
      stageContext: {
        inventoryNotes: 'Capture the serial plate and top cover.',
        testingNotes: 'Passed tuner test.',
        testingCosmeticNotes: 'Light wear on the top cover edges.',
        existingAttachments: [{ id: 'att-1', url: '/api/media/used-gear-workflow/uc?id=file-hero', filename: 'hero.jpg' }],
        intakeReferenceAttachments: [{ id: 'att-3', url: '/api/media/used-gear-workflow/uc?export=view&id=file-intake', filename: 'intake.jpg' }],
        testingReferenceAttachments: [{ id: 'att-2', url: '/api/media/used-gear-workflow/uc?id=file-testing', filename: 'testing.jpg' }],
        imageMetadata: [
          {
            attachmentId: 'att-1',
            url: '/api/media/used-gear-workflow/uc?id=file-hero',
            filename: 'hero.jpg',
            alt: 'Original hero shot',
            sortOrder: 1,
            sourceStage: 'photos',
            includedInListing: true,
          },
          {
            attachmentId: 'att-2',
            url: '/api/media/used-gear-workflow/uc?id=file-testing',
            filename: 'testing.jpg',
            alt: 'Bench proof',
            sortOrder: 2,
            sourceStage: 'testing',
            includedInListing: false,
          },
        ],
      },
      values: {
        cost: '1200',
        sku: 'SKU-400',
        make: 'Sansui',
        model: '9090DB',
        componentType: 'Receiver',
        originalBox: 'No',
        manual: 'Included',
        remote: 'No',
        powerCable: 'Included',
        additionalItems: 'Rack handles',
        audiogonRating: '7/10',
        cosmeticConditionNotes: 'Front panel is strong.',
        imageFiles: [],
        photoDate: '2026-05-07',
        status: "Photo'd",
      },
    });
    submitPhotosFormMock.mockResolvedValue({
      recordId: 'rec-photo',
      sku: 'SKU-400',
      action: 'updated',
    });
  });

  it('renders the back-arrow action for the photography queue when a directory callback is provided', async () => {
    const onBackToDirectory = vi.fn();

    renderTab(<PhotosFormTab recordId="rec-photo" onBackToDirectory={onBackToDirectory} />);

    await screen.findByRole('heading', { name: 'SKU-400' });

    fireEvent.click(screen.getByRole('button', { name: 'Back to Photography' }));
    expect(onBackToDirectory).toHaveBeenCalledTimes(1);
  });

  it('warns about missing included-item confirmations when moving the item on, and saves the move once confirmed', async () => {
    renderTab(<PhotosFormTab recordId="rec-photo" />);

    await screen.findByRole('heading', { name: 'SKU-400' });

    expect(screen.queryByLabelText('Alt text for testing.jpg')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Additional Items')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Audiogon Rating')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Original Box')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Manual')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Remote')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Power Cable')).not.toBeInTheDocument();
    expect(screen.getByText('Cosmetic Notes')).toBeInTheDocument();
    expect(screen.queryByLabelText('Status')).not.toBeInTheDocument();
    expect(screen.queryByText('Status')).not.toBeInTheDocument();
    expect(screen.queryByText("Photo'd")).not.toBeInTheDocument();
    // Audiogon Rating belongs to Testing: neither ours nor the seller's shows on Photography.
    expect(screen.queryByText(/Audiogon Rating/)).not.toBeInTheDocument();
    expect(screen.queryByText('7/10')).not.toBeInTheDocument();
    expect(screen.getAllByText('Original Box').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Manual').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Remote').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Power Cable').length).toBeGreaterThan(0);
    expect(screen.queryByText('Please confirm')).not.toBeInTheDocument();
    expect(screen.getByText('Photos should cover all sides of the unit with close ups of any cosmetic issues. Photograph additional items also.')).toBeInTheDocument();
    expect(screen.getAllByText('Additional Items').length).toBeGreaterThan(0);
    expect(screen.getByText('Rack handles')).toBeInTheDocument();
    // Cost is finance-only; without a finance role signed in it stays off the Photography snapshot.
    expect(screen.queryByText('Cost')).not.toBeInTheDocument();
    expect(screen.queryByText('1200')).not.toBeInTheDocument();
    expect(screen.getByText('Inventory Notes')).toBeInTheDocument();
    expect(screen.getByText('Capture the serial plate and top cover.')).toBeInTheDocument();
    expect(screen.getByText('Testing Cosmetic Notes')).toBeInTheDocument();
    expect(screen.getByText('Light wear on the top cover edges.')).toBeInTheDocument();
    expect(screen.getByText('Intake Images')).toBeInTheDocument();
    expect(screen.getByText('Testing Images')).toBeInTheDocument();
    expect(screen.getByText('intake.jpg')).toBeInTheDocument();
    expect(screen.getByText('testing.jpg')).toBeInTheDocument();
    expect(screen.queryByText('Customer Intake Reference')).not.toBeInTheDocument();
    expect(await screen.findByAltText('intake.jpg')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Workflow Status'), { target: { value: 'Awaiting Pre-Listing Review' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save & Move' }));
    await screen.findByText('Not done yet: Confirm that the following included items were checked and photographed: Manual, Power Cable, Additional Items.');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(submitPhotosFormMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Photos Complete' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('I checked and photographed Manual for this unit.'));
    fireEvent.click(screen.getByLabelText('I checked and photographed Power Cable for this unit.'));
    fireEvent.click(screen.getByLabelText('I checked and photographed Additional Items for this unit.'));
    const initialLoad = await loadPhotosFormValuesMock.mock.results[0].value;
    loadPhotosFormValuesMock.mockResolvedValueOnce({
      ...initialLoad,
      stageContext: {
        ...initialLoad.stageContext,
        imageMetadata: initialLoad.stageContext.imageMetadata.map((entry: { filename: string }) => (
          entry.filename === 'hero.jpg' ? { ...entry, alt: 'Updated hero shot' } : entry
        )),
      },
    });
    fireEvent.change(screen.getByLabelText('Alt text for hero.jpg'), { target: { value: 'Updated hero shot' } });
    fireEvent.change(screen.getByLabelText('Workflow Status'), { target: { value: 'Awaiting Pre-Listing Review' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save & Move' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move item' }));

    await waitFor(() => {
      expect(submitPhotosFormMock).toHaveBeenCalledWith(expect.any(Object), 'rec-photo', expect.objectContaining({
        workflowStatus: 'Awaiting Pre-Listing Review',
        recordSource: 'used-gear-workflow',
        originalImageMetadata: expect.arrayContaining([expect.objectContaining({ alt: 'Original hero shot' })]),
        imageUploadAssets: [],
        imageMetadata: [
          expect.objectContaining({
            attachmentId: 'att-1',
            url: '/api/media/used-gear-workflow/uc?id=file-hero',
            filename: 'hero.jpg',
            alt: 'Updated hero shot',
            sourceStage: 'photos',
            includedInListing: true,
          }),
          expect.objectContaining({
            attachmentId: 'att-2',
            url: '/api/media/used-gear-workflow/uc?id=file-testing',
            filename: 'testing.jpg',
            alt: 'Bench proof',
            sourceStage: 'testing',
            includedInListing: false,
          }),
        ],
      }));
    });
    await screen.findByText(/Photography changes saved/);
    fireEvent.change(screen.getByLabelText('Alt text for hero.jpg'), { target: { value: 'Original hero shot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Photos' }));
    await waitFor(() => {
      expect(submitPhotosFormMock).toHaveBeenLastCalledWith(expect.any(Object), 'rec-photo', expect.objectContaining({
        originalImageMetadata: expect.arrayContaining([expect.objectContaining({ alt: 'Updated hero shot' })]),
        imageMetadata: expect.arrayContaining([expect.objectContaining({ alt: 'Original hero shot' })]),
      }));
    });
  });

  it('submits upload-editor files through the photos save flow', async () => {
    renderTab(<PhotosFormTab recordId="rec-photo" />);

    await screen.findByRole('heading', { name: 'SKU-400' });

    fireEvent.click(screen.getByRole('button', { name: 'Mock add processed photos' }));
    fireEvent.click(screen.getByLabelText('I checked and photographed Manual for this unit.'));
    fireEvent.click(screen.getByLabelText('I checked and photographed Power Cable for this unit.'));
    fireEvent.click(screen.getByLabelText('I checked and photographed Additional Items for this unit.'));
    fireEvent.click(screen.getByRole('button', { name: 'Save Photos' }));

    await waitFor(() => {
      expect(submitPhotosFormMock).toHaveBeenCalled();
    });

    expect(submitPhotosFormMock).toHaveBeenLastCalledWith(expect.any(Object), 'rec-photo', expect.objectContaining({
      workflowStatus: undefined,
      imageUploadAssets: [
        expect.objectContaining({
          originalFile: expect.objectContaining({ name: 'original-photo.jpg' }),
          uploadFile: expect.objectContaining({ name: 'processed-photo.jpg' }),
        }),
      ],
    }));

    const latestCall = submitPhotosFormMock.mock.calls[submitPhotosFormMock.mock.calls.length - 1];
    const [submittedValues] = latestCall as [
      { imageFiles: File[] },
      string,
      unknown,
    ];

    expect(submittedValues.imageFiles).toHaveLength(1);
    expect(submittedValues.imageFiles[0]?.name).toBe('processed-photo.jpg');
  });

  it('blocks save when no images exist on the record or in the upload editor', async () => {
    loadPhotosFormValuesMock.mockResolvedValueOnce(buildNoImageLoad());

    renderTab(<PhotosFormTab recordId="rec-photo" />);

    await screen.findByRole('heading', { name: 'SKU-400' });

    fireEvent.click(screen.getByRole('button', { name: 'Save Photos' }));

    expect(await screen.findByText('Upload at least one image before submitting the Photos form.')).toBeInTheDocument();
    expect(submitPhotosFormMock).not.toHaveBeenCalled();
  });

  it('moves an item without photos back to Testing instead of blocking on the image rule', async () => {
    loadPhotosFormValuesMock.mockResolvedValueOnce({ ...buildNoImageLoad(), workflowStatus: 'Photography In Progress' });

    renderTab(<PhotosFormTab recordId="rec-photo" />);

    await screen.findByRole('heading', { name: 'SKU-400' });

    fireEvent.change(screen.getByLabelText('Workflow Status'), { target: { value: 'Testing In Progress' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save & Move' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move item' }));

    await waitFor(() => expect(submitPhotosFormMock).toHaveBeenCalledWith(
      expect.anything(),
      'rec-photo',
      expect.objectContaining({ workflowStatus: 'Testing In Progress' }),
    ));
    expect(screen.queryByText('Upload at least one image before submitting the Photos form.')).not.toBeInTheDocument();
  });

  it('shows processing progress and disables submission while photo images are still being prepared', async () => {
    renderTab(<PhotosFormTab recordId="rec-photo" />);

    await screen.findByRole('heading', { name: 'SKU-400' });

    fireEvent.click(screen.getByRole('button', { name: 'Mock photo processing in progress' }));

    expect(await screen.findByText('Preparing images: 2 of 3 ready. 1 still processing.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Processing images...' })).toBeDisabled();
    expect(screen.getByLabelText('Workflow Status')).toBeDisabled();
  });

  it('shows upload progress while photo images are being submitted', async () => {
    const resolveSubmitRef: { current?: (value: { recordId: string; sku: string; action: 'updated' }) => void } = {};
    submitPhotosFormMock.mockImplementationOnce(async (_values, _recordId, options) => {
      options?.onImageUploadProgress?.({ total: 1, completed: 0, currentFilename: 'processed-photo.jpg', phase: 'uploading' });
      await Promise.resolve();
      options?.onImageUploadProgress?.({ total: 1, completed: 1, currentFilename: '', phase: 'finalizing' });
      return await new Promise<{ recordId: string; sku: string; action: 'updated' }>((resolve) => {
        resolveSubmitRef.current = resolve;
      });
    });

    renderTab(<PhotosFormTab recordId="rec-photo" />);

    await screen.findByRole('heading', { name: 'SKU-400' });

    fireEvent.click(screen.getByRole('button', { name: 'Mock add processed photos' }));
    fireEvent.click(screen.getByLabelText('I checked and photographed Manual for this unit.'));
    fireEvent.click(screen.getByLabelText('I checked and photographed Power Cable for this unit.'));
    fireEvent.click(screen.getByLabelText('I checked and photographed Additional Items for this unit.'));
    fireEvent.click(screen.getByRole('button', { name: 'Save Photos' }));

    expect(await screen.findByText('Uploading images: 0 of 1 complete. Current file: processed-photo.jpg.')).toBeInTheDocument();
    expect(await screen.findByText('Finalizing saved image metadata for 1 image.')).toBeInTheDocument();

    if (!resolveSubmitRef.current) {
      throw new Error('Expected photos submit promise resolver to be assigned.');
    }

    resolveSubmitRef.current({ recordId: 'rec-photo', sku: 'SKU-400', action: 'updated' });

    await waitFor(() => {
      expect(screen.queryByText('Uploading images: 0 of 1 complete. Current file: processed-photo.jpg.')).not.toBeInTheDocument();
      expect(screen.queryByText('Finalizing saved image metadata for 1 image.')).not.toBeInTheDocument();
    });
  });
});
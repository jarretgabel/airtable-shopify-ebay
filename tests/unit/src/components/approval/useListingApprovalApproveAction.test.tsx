import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useListingApprovalApproveAction } from '@/components/approval/useListingApprovalApproveAction';
import type { ListingRecord } from '@/types/records';

const { trackWorkflowEventMock } = vi.hoisted(() => ({
  trackWorkflowEventMock: vi.fn(),
}));

vi.mock('@/services/currentUserAudit', () => ({
  resolveCurrentActorName: vi.fn(() => 'Taylor Reviewer'),
}));

vi.mock('@/services/workflowAnalytics', () => ({
  trackWorkflowEvent: trackWorkflowEventMock,
}));

const record: ListingRecord = {
  id: 'rec-approve-1',
  createdTime: '2026-04-29T00:00:00.000Z',
  fields: {
    Name: 'McIntosh MA6900',
    'Approved For Publish At': '',
    'Pre-Listing Reviewed At': '',
    'Pre-Listing Reviewed By': '',
  },
};

describe('useListingApprovalApproveAction', () => {
  beforeEach(() => {
    trackWorkflowEventMock.mockReset();
  });

  it('blocks approval and shows a warning when required fields are missing', async () => {
    const requestConfirmation = vi.fn();
    const pushInlineActionNotice = vi.fn();
    const saveRecord = vi.fn();

    const { result } = renderHook(() => useListingApprovalApproveAction({
      selectedRecord: record,
      approvalChannel: 'shopify',
      actualFieldNames: ['Name'],
      approvedFieldName: 'Approved',
      tableReference: 'appApproval/viwApproval',
      tableName: 'Approval',
      formValues: {},
      setFormValue: vi.fn(),
      saveRecord,
      createShopifyDraftOnApprove: false,
      shopifyApprovalPreview: null,
      loadShopifyApprovalPreviewNow: vi.fn(),
      syncExistingShopifyListing: vi.fn(),
      describeShopifyCreateError: vi.fn(),
      resolveShopifyCategoryId: vi.fn(),
      upsertShopifyProductWithCollectionFallback: vi.fn(),
      canUpdateApprovedShopifyListing: false,
      hasMissingShopifyRequiredFields: true,
      hasMissingEbayRequiredFields: false,
      missingShopifyRequiredFieldLabels: ['Title'],
      missingEbayRequiredFieldLabels: [],
      approvalPublishSource: 'approval-shopify',
      onBackToList: vi.fn(),
      pushInlineActionNotice,
      requestConfirmation,
    }));

    await act(async () => {
      await result.current.handlePrimaryAction();
    });

    expect(pushInlineActionNotice).toHaveBeenCalledWith(
      'warning',
      'Required Shopify fields missing',
      'Complete required fields before approving: Title',
    );
    expect(requestConfirmation).not.toHaveBeenCalled();
    expect(saveRecord).not.toHaveBeenCalled();
  });

  it.each([true, false])('stops on unreviewed facts before a Shopify sync (update existing: %s)', async (canUpdateApprovedShopifyListing) => {
    const requestConfirmation = vi.fn();
    const pushInlineActionNotice = vi.fn();
    const saveRecord = vi.fn();
    const { result } = renderHook(() => useListingApprovalApproveAction({
      selectedRecord: { ...record, fields: { ...record.fields, Description: 'Rare version [CHECK]' } },
      approvalChannel: 'shopify',
      actualFieldNames: ['Name'],
      approvedFieldName: 'Approved',
      tableReference: 'appApproval/viwApproval',
      tableName: 'Approval',
      formValues: {},
      setFormValue: vi.fn(),
      saveRecord,
      createShopifyDraftOnApprove: true,
      shopifyApprovalPreview: null,
      loadShopifyApprovalPreviewNow: vi.fn(),
      syncExistingShopifyListing: vi.fn(),
      describeShopifyCreateError: vi.fn(),
      resolveShopifyCategoryId: vi.fn(),
      upsertShopifyProductWithCollectionFallback: vi.fn(),
      canUpdateApprovedShopifyListing,
      hasMissingShopifyRequiredFields: false,
      hasMissingEbayRequiredFields: false,
      missingShopifyRequiredFieldLabels: [],
      missingEbayRequiredFieldLabels: [],
      approvalPublishSource: 'approval-shopify',
      onBackToList: vi.fn(),
      pushInlineActionNotice,
      requestConfirmation,
    }));
    await act(async () => result.current.handlePrimaryAction());

    expect(pushInlineActionNotice).toHaveBeenCalledWith('warning', 'Listing needs review', expect.stringContaining('Description contains [CHECK]'));
    expect(requestConfirmation).not.toHaveBeenCalled();
    expect(saveRecord).not.toHaveBeenCalled();
  });

  it('confirms and saves approval when the record is ready', async () => {
    const requestConfirmation = vi.fn(async () => true);
    const pushInlineActionNotice = vi.fn();
    const onBackToList = vi.fn();
    const saveRecord = vi.fn(async (_forceApproved, _selectedRecord, _tableReference, _tableName, _actualFieldNames, _approvedFieldName, onSuccess) => {
      onSuccess();
      return true;
    });

    const { result } = renderHook(() => useListingApprovalApproveAction({
      selectedRecord: record,
      approvalChannel: 'shopify',
      actualFieldNames: ['Name'],
      approvedFieldName: 'Approved',
      tableReference: 'appApproval/viwApproval',
      tableName: 'Approval',
      formValues: {},
      setFormValue: vi.fn(),
      saveRecord,
      createShopifyDraftOnApprove: false,
      shopifyApprovalPreview: null,
      loadShopifyApprovalPreviewNow: vi.fn(),
      syncExistingShopifyListing: vi.fn(),
      describeShopifyCreateError: vi.fn(),
      resolveShopifyCategoryId: vi.fn(),
      upsertShopifyProductWithCollectionFallback: vi.fn(),
      canUpdateApprovedShopifyListing: false,
      hasMissingShopifyRequiredFields: false,
      hasMissingEbayRequiredFields: false,
      missingShopifyRequiredFieldLabels: [],
      missingEbayRequiredFieldLabels: [],
      approvalPublishSource: 'approval-shopify',
      onBackToList,
      pushInlineActionNotice,
      requestConfirmation,
    }));

    await act(async () => {
      await result.current.handlePrimaryAction();
    });

    // This record has no photos, so the no-finished-photos warning (#50) comes first.
    expect(requestConfirmation).toHaveBeenCalledTimes(2);
    expect(requestConfirmation).toHaveBeenNthCalledWith(1, expect.objectContaining({ title: 'No finished photos', confirmLabel: 'Approve anyway' }));
    expect(saveRecord).toHaveBeenCalledWith(
      true,
      record,
      'appApproval/viwApproval',
      'Approval',
      ['Name'],
      'Approved',
      onBackToList,
      'approve-only',
      {
        'Approved For Publish At': expect.any(String),
        'Pre-Listing Reviewed At': expect.any(String),
        'Pre-Listing Reviewed By': 'Taylor Reviewer',
      },
    );
    expect(onBackToList).toHaveBeenCalledTimes(1);
    expect(trackWorkflowEventMock).toHaveBeenCalledWith('approval_approved', {
      recordId: 'rec-approve-1',
      tableReference: 'appApproval/viwApproval',
    });
    expect(pushInlineActionNotice).not.toHaveBeenCalledWith('error', 'Approval failed', expect.any(String));
  });

  describe('no finished photos warning (#50)', () => {
    function renderApprove(fields: Record<string, unknown>, approvalChannel: 'shopify' | 'ebay', requestConfirmation: ReturnType<typeof vi.fn>) {
      const saveRecord = vi.fn(async () => true);
      const { result } = renderHook(() => useListingApprovalApproveAction({
        selectedRecord: { ...record, fields: { ...record.fields, ...fields } },
        approvalChannel,
        actualFieldNames: ['Name'],
        approvedFieldName: 'Approved',
        tableReference: 'appApproval/viwApproval',
        tableName: 'Approval',
        formValues: {},
        setFormValue: vi.fn(),
        saveRecord,
        createShopifyDraftOnApprove: false,
        shopifyApprovalPreview: null,
        loadShopifyApprovalPreviewNow: vi.fn(),
        syncExistingShopifyListing: vi.fn(),
        describeShopifyCreateError: vi.fn(),
        resolveShopifyCategoryId: vi.fn(),
        upsertShopifyProductWithCollectionFallback: vi.fn(),
        canUpdateApprovedShopifyListing: false,
        hasMissingShopifyRequiredFields: false,
        hasMissingEbayRequiredFields: false,
        missingShopifyRequiredFieldLabels: [],
        missingEbayRequiredFieldLabels: [],
        approvalPublishSource: approvalChannel === 'shopify' ? 'approval-shopify' : 'approval-ebay',
        onBackToList: vi.fn(),
        pushInlineActionNotice: vi.fn(),
        requestConfirmation: requestConfirmation as (request: unknown) => Promise<boolean>,
      }));
      return { result, saveRecord };
    }
    const metadata = (filename: string, sourceStage: string) => JSON.stringify([{ url: '/api/media/used-gear-workflow/rec/x.jpg', filename, sourceStage, includedInListing: true }]);

    it.each([['shopify', 'Shopify'], ['ebay', 'eBay']] as const)('warns before approving for %s with only originals and does not approve on Go back', async (channel, label) => {
      const requestConfirmation = vi.fn(async () => false);
      const { result, saveRecord } = renderApprove({ 'Workflow Image Metadata JSON': metadata('front-original.jpg', 'photos') }, channel, requestConfirmation);
      await act(async () => { await result.current.handlePrimaryAction(); });

      expect(requestConfirmation).toHaveBeenCalledOnce();
      expect(requestConfirmation).toHaveBeenNthCalledWith(1, expect.objectContaining({ title: 'No finished photos', confirmLabel: 'Approve anyway' }));
      expect(requestConfirmation).toHaveBeenNthCalledWith(1, expect.objectContaining({ message: expect.stringContaining(label) }));
      expect(saveRecord).not.toHaveBeenCalled();
    });

    it('does not warn when a finished photo is included', async () => {
      const requestConfirmation = vi.fn(async () => true);
      const { result, saveRecord } = renderApprove({ 'Workflow Image Metadata JSON': metadata('front.jpg', 'photos') }, 'ebay', requestConfirmation);
      await act(async () => { await result.current.handlePrimaryAction(); });

      expect(requestConfirmation).toHaveBeenCalledOnce();
      expect(requestConfirmation).toHaveBeenNthCalledWith(1, expect.objectContaining({ title: 'Approve listing for publishing' }));
      expect(saveRecord).toHaveBeenCalledOnce();
    });
  });
});

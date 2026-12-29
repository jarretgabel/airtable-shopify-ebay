import type { ApprovalTabViewModel } from '@/app/appTabViewModels';
import { useListingApprovalCombinedFieldState } from '@/components/approval/useListingApprovalCombinedFieldState';
import { useListingApprovalPreviewState } from '@/components/approval/useListingApprovalPreviewState';
import { useListingApprovalPublishState } from '@/components/approval/useListingApprovalPublishState';
import type { ListingRecord } from '@/types/records';

interface UseListingApprovalDerivedStateParams {
  records: ListingRecord[];
  selectedRecordId: ApprovalTabViewModel['selectedRecordId'];
  actualFieldNames: string[];
  allFieldNames: string[];
  approvalChannel: 'shopify' | 'ebay' | 'combined';
  isCombinedApproval: boolean;
  formValues: Record<string, string>;
  initialFormValues: Record<string, string>;
  fieldKinds: Record<string, 'boolean' | 'number' | 'json' | 'text'>;
  setFormValue: (fieldName: string, value: string) => void;
  setDerivedFormValue: (fieldName: string, value: string) => void;
  ebayCategoryLabelsById: Record<string, string>;
  tableReference: string;
  tableName?: string;
}

export function useListingApprovalDerivedState({
  records,
  selectedRecordId,
  actualFieldNames,
  allFieldNames,
  approvalChannel,
  isCombinedApproval,
  formValues,
  initialFormValues,
  fieldKinds,
  setFormValue,
  setDerivedFormValue,
  ebayCategoryLabelsById,
  tableReference,
  tableName,
}: UseListingApprovalDerivedStateParams) {
  const combinedFieldState = useListingApprovalCombinedFieldState({
    records,
    selectedRecordId,
    actualFieldNames,
    allFieldNames,
    isCombinedApproval,
    formValues,
    initialFormValues,
    setFormValue,
    setDerivedFormValue,
  });

  const previewState = useListingApprovalPreviewState({
    approvalChannel,
    isCombinedApproval,
    selectedRecord: combinedFieldState.selectedRecord,
    fieldKinds,
    formValues,
    setDerivedFormValue,
    ebayCategoryLabelsById,
    combinedEbayBodyHtmlFieldName: combinedFieldState.combinedEbayBodyHtmlFieldName,
    combinedEbayTestingNotesFieldName: combinedFieldState.combinedEbayTestingNotesFieldName,
    combinedEbayTitleFieldName: combinedFieldState.combinedEbayTitleFieldName,
    combinedDescriptionFieldName: combinedFieldState.combinedDescriptionFieldName,
    combinedMakeFieldName: combinedFieldState.combinedMakeFieldName,
    combinedModelFieldName: combinedFieldState.combinedModelFieldName,
    combinedSharedKeyFeaturesFieldName: combinedFieldState.combinedSharedKeyFeaturesFieldName,
  });

  const publishState = useListingApprovalPublishState({
    allFieldNames,
    approvalChannel,
    formValues,
    initialFormValues,
    mergedDraftSourceFields: previewState.mergedDraftSourceFields,
    selectedRecord: combinedFieldState.selectedRecord,
    combinedSharedFieldNames: combinedFieldState.combinedSharedFieldNames,
    combinedShopifyOnlyFieldNames: combinedFieldState.combinedShopifyOnlyFieldNames,
    combinedEbayOnlyFieldNames: combinedFieldState.combinedEbayOnlyFieldNames,
    tableReference,
    tableName,
  });

  return {
    ...combinedFieldState,
    ...previewState,
    ...publishState,
  };
}
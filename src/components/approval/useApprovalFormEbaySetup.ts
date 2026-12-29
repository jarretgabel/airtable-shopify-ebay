import type { ApprovalFormFieldSetupParams } from './approvalFormFieldSetupTypes';
import { useApprovalFormEbayCategorySetup } from './useApprovalFormEbayCategorySetup';
import { useApprovalFormEbayEditorSetup } from './useApprovalFormEbayEditorSetup';

type UseApprovalFormEbaySetupParams = Pick<ApprovalFormFieldSetupParams,
  'approvalChannel'
  | 'isCombinedApproval'
  | 'allFieldNames'
  | 'writableFieldNames'
  | 'formValues'
  | 'originalFieldValues'
  | 'setFormValue'
  | 'setDerivedFormValue'
>;

export function useApprovalFormEbaySetup({
  approvalChannel,
  isCombinedApproval,
  allFieldNames,
  writableFieldNames,
  formValues,
  originalFieldValues,
  setFormValue,
  setDerivedFormValue,
}: UseApprovalFormEbaySetupParams) {
  const categorySetup = useApprovalFormEbayCategorySetup({
    approvalChannel,
    isCombinedApproval,
    allFieldNames,
    writableFieldNames,
    formValues,
    originalFieldValues,
    setFormValue,
  });
  const editorSetup = useApprovalFormEbayEditorSetup({
    approvalChannel,
    isCombinedApproval,
    allFieldNames,
    writableFieldNames,
    formValues,
    originalFieldValues,
    setFormValue,
    setDerivedFormValue,
    ebayMarketplaceId: categorySetup.ebayMarketplaceId,
    isEbayListingForm: categorySetup.isEbayListingForm,
  });

  return {
    ...categorySetup,
    ...editorSetup,
  };
}
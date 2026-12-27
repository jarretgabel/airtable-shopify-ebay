import { recordTitle } from '@/app/appNavigation';
import { trackWorkflowEvent } from '@/services/workflowAnalytics';
import { useNotificationStore } from '@/stores/notificationStore';
import { saveEbayApprovalSupplementalFields } from './listingApprovalEbayFieldPersistence';
import { getChangedWeightValidationError } from './listingApprovalActionValidation';
import { buildListingApprovalSaveResultNotification } from './listingApprovalResultSummary';
import { useApprovalStore, toFormValue } from '@/stores/approvalStore';
import type { UseListingApprovalRecordActionsParams } from './listingApprovalRecordActionTypes';

type SaveActionsParams = Pick<UseListingApprovalRecordActionsParams,
  'selectedRecord'
  | 'approvalChannel'
  | 'allFieldNames'
  | 'approvedFieldName'
  | 'actualFieldNames'
  | 'tableReference'
  | 'tableName'
  | 'formValues'
  | 'setFormValue'
  | 'setDerivedFormValue'
  | 'hydrateForm'
  | 'saveRecord'
  | 'bodyHtmlPreview'
  | 'ebayBodyHtmlSaveFieldName'
  | 'shouldForceEbayBodyHtmlSave'
  | 'combinedSharedKeyFeaturesFieldName'
  | 'combinedEbayTestingNotesFieldName'
  | 'priceFieldName'
  | 'pushInlineActionNotice'
  | 'changedFieldNames'
  | 'requestConfirmation'
>;

export function useListingApprovalSaveActions({
  selectedRecord,
  approvalChannel,
  allFieldNames,
  approvedFieldName,
  actualFieldNames,
  tableReference,
  tableName,
  setDerivedFormValue,
  hydrateForm,
  saveRecord,
  bodyHtmlPreview,
  ebayBodyHtmlSaveFieldName,
  shouldForceEbayBodyHtmlSave,
  combinedSharedKeyFeaturesFieldName,
  combinedEbayTestingNotesFieldName,
  priceFieldName,
  pushInlineActionNotice,
  changedFieldNames,
  requestConfirmation,
}: SaveActionsParams) {
  const pushResultNotification = useNotificationStore.getState().upsertByKey;

  const getEffectiveChangedFieldNames = (): string[] => {
    if (!selectedRecord) return [];

    const latestStoreState = useApprovalStore.getState();
    const latestFormValues = latestStoreState.formValues;
    const savedBaseline = latestStoreState.initialFormValues;

    const liveChangedFieldNames = Object.entries(latestFormValues)
      .filter(([fieldName, currentValue]) => {
        const baseline = savedBaseline[fieldName] ?? toFormValue(selectedRecord.fields[fieldName]);
        return currentValue !== baseline;
      })
      .map(([fieldName]) => fieldName);

    return liveChangedFieldNames.length > 0 ? liveChangedFieldNames : changedFieldNames;
  };

  const handleResetData = async () => {
    if (!selectedRecord) return;
    const confirmed = await requestConfirmation({
      title: 'Reset page data',
      message: 'Discard local edits and restore the current values for this record.',
      confirmLabel: 'Reset page data',
      bullets: [
        `Record: ${recordTitle(selectedRecord.fields)}`,
        `${changedFieldNames.length} unsaved field${changedFieldNames.length === 1 ? '' : 's'} will be discarded.`,
      ],
    });
    if (!confirmed) return;
    const hydrateFieldNames = Array.from(new Set([
      ...allFieldNames,
      ...Object.keys(selectedRecord.fields),
    ])).sort((left, right) => left.localeCompare(right));
    hydrateForm(selectedRecord, hydrateFieldNames, approvedFieldName);
    pushInlineActionNotice('info', 'Page data reset', 'Form values were restored to current values.');
  };

  const saveCurrentUpdates = async (effectiveChangedFieldNames: string[]): Promise<boolean> => {
    if (!selectedRecord) return false;
    trackWorkflowEvent('approval_saved', {
      recordId: selectedRecord.id,
      tableReference,
    });

    const runSave = async () => {
      const latestFormValues = useApprovalStore.getState().formValues;
      // Checked before the eBay fields below are written, so a bad weight can't leave a half-saved listing.
      const weightError = getChangedWeightValidationError(effectiveChangedFieldNames, latestFormValues);
      if (weightError) throw new Error(weightError);

      if (approvalChannel === 'ebay' || approvalChannel === 'combined') {
        await saveEbayApprovalSupplementalFields({
          selectedRecord,
          tableReference,
          tableName,
          formValues: latestFormValues,
          setFormValue: setDerivedFormValue ?? useApprovalStore.getState().setDerivedFormValue,
          priceFieldName,
          bodyHtmlPreview,
          ebayBodyHtmlSaveFieldName,
          shouldForceEbayBodyHtmlSave,
          combinedSharedKeyFeaturesFieldName,
          combinedEbayTestingNotesFieldName,
        });
      }

      const saveSucceeded = await saveRecord(
        false,
        selectedRecord,
        tableReference,
        tableName,
        actualFieldNames,
        approvedFieldName,
        () => undefined,
        'full',
      );

      if (saveSucceeded) {
        pushInlineActionNotice('success', 'Listing updated', 'Listing changes were saved.');
        pushResultNotification(
          `approval-save-result:${selectedRecord.id}`,
          buildListingApprovalSaveResultNotification({
            record: selectedRecord,
            approvalChannel,
            changedFieldCount: effectiveChangedFieldNames.length,
            succeeded: true,
          }),
        );
        return true;
      } else {
        const saveErrorMessage = useApprovalStore.getState().error
          || 'Could not save listing changes. Review the error section and try again.';
        pushInlineActionNotice('error', 'Save failed', saveErrorMessage);
        pushResultNotification(
          `approval-save-result:${selectedRecord.id}`,
          buildListingApprovalSaveResultNotification({
            record: selectedRecord,
            approvalChannel,
            changedFieldCount: effectiveChangedFieldNames.length,
            succeeded: false,
            errorMessage: saveErrorMessage,
          }),
        );
        return false;
      }
    };

    try {
      return await runSave();
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'Unable to save listing changes.';
      pushInlineActionNotice('error', 'Save failed', message);
      pushResultNotification(
        `approval-save-result:${selectedRecord.id}`,
        buildListingApprovalSaveResultNotification({
          record: selectedRecord,
          approvalChannel,
          changedFieldCount: effectiveChangedFieldNames.length,
          succeeded: false,
          errorMessage: message,
        }),
      );
      return false;
    }
  };

  const savePendingUpdates = async (): Promise<boolean> => {
    const effectiveChangedFieldNames = getEffectiveChangedFieldNames();
    if (effectiveChangedFieldNames.length === 0) return true;
    return saveCurrentUpdates(effectiveChangedFieldNames);
  };

  const handleSaveUpdates = async () => {
    if (!selectedRecord) return;
    const effectiveChangedFieldNames = getEffectiveChangedFieldNames();
    const confirmed = await requestConfirmation({
      title: 'Save listing updates',
      message: 'Write the current page values for this listing.',
      confirmLabel: 'Save updates',
      bullets: [
        `Record: ${recordTitle(selectedRecord.fields)}`,
        `Channel: ${approvalChannel}`,
        `${effectiveChangedFieldNames.length} changed field${effectiveChangedFieldNames.length === 1 ? '' : 's'} will be saved.`,
      ],
    });
    if (!confirmed) return;
    await saveCurrentUpdates(effectiveChangedFieldNames);
  };

  return {
    handleResetData,
    handleSaveUpdates,
    savePendingUpdates,
  };
}
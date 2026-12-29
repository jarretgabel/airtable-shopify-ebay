import { useEffect } from 'react';
import {
  normalizeKeyFeatureLabel,
  serializeKeyFeatureEntries,
  shouldMoveTestingEntryToSharedKeyFeatures,
} from '@/components/approval/listingApprovalFieldHelpers';
import { parseKeyFeatureEntries } from '@/services/shopifyBodyHtml';

function isStructuredTestingNotesValue(rawValue: string): boolean {
  const trimmed = rawValue.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('[')) return true;
  if (trimmed.includes('\t')) return true;
  if (trimmed.includes(',')) return true;
  return trimmed.split(/\r?\n/).some((line) => line.includes(':'));
}

interface UseListingApprovalCombinedFieldSyncParams {
  isCombinedApproval: boolean;
  formValues: Record<string, string>;
  setDerivedFormValue: (fieldName: string, value: string) => void;
  combinedSharedKeyFeaturesFieldName: string;
  combinedEbayTestingNotesFieldName: string;
}

export function useListingApprovalCombinedFieldSync({
  isCombinedApproval,
  formValues,
  setDerivedFormValue,
  combinedSharedKeyFeaturesFieldName,
  combinedEbayTestingNotesFieldName,
}: UseListingApprovalCombinedFieldSyncParams) {
  useEffect(() => {
    if (!isCombinedApproval) return;
    if (!combinedSharedKeyFeaturesFieldName || !combinedEbayTestingNotesFieldName) return;

    const testingNotesRaw = formValues[combinedEbayTestingNotesFieldName] ?? '';
    if (!isStructuredTestingNotesValue(testingNotesRaw)) return;

    const sharedEntries = parseKeyFeatureEntries(formValues[combinedSharedKeyFeaturesFieldName] ?? '');
    const ebayEntries = parseKeyFeatureEntries(testingNotesRaw);
    const transferredEntries = ebayEntries.filter((entry) => shouldMoveTestingEntryToSharedKeyFeatures(entry.feature));
    if (transferredEntries.length === 0) return;

    const remainingEbayEntries = ebayEntries.filter((entry) => !shouldMoveTestingEntryToSharedKeyFeatures(entry.feature));
    const mergedSharedEntries = [...sharedEntries];

    for (const transferredEntry of transferredEntries) {
      const existingIndex = mergedSharedEntries.findIndex(
        (entry) => normalizeKeyFeatureLabel(entry.feature) === normalizeKeyFeatureLabel(transferredEntry.feature),
      );

      if (existingIndex === -1) {
        mergedSharedEntries.push(transferredEntry);
        continue;
      }

      mergedSharedEntries[existingIndex] = transferredEntry;
    }

    const nextSharedValue = serializeKeyFeatureEntries(mergedSharedEntries, combinedSharedKeyFeaturesFieldName);
    const nextEbayValue = serializeKeyFeatureEntries(remainingEbayEntries, combinedEbayTestingNotesFieldName);

    if ((formValues[combinedSharedKeyFeaturesFieldName] ?? '') !== nextSharedValue) {
      setDerivedFormValue(combinedSharedKeyFeaturesFieldName, nextSharedValue);
    }

    if ((formValues[combinedEbayTestingNotesFieldName] ?? '') !== nextEbayValue) {
      setDerivedFormValue(combinedEbayTestingNotesFieldName, nextEbayValue);
    }
  }, [
    combinedEbayTestingNotesFieldName,
    combinedSharedKeyFeaturesFieldName,
    formValues,
    isCombinedApproval,
    setDerivedFormValue,
  ]);
}
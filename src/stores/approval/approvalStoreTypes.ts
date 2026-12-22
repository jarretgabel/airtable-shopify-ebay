import { ListingRecord } from '@/types/records';
import type { ApprovalFieldKind } from '@/stores/approval/approvalStoreFieldUtils';

export interface ApprovalStore {
  records: ListingRecord[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  listingFormatOptions: string[];
  listingDurationOptions: string[];
  formValues: Record<string, string>;
  initialFormValues: Record<string, string>;
  fieldKinds: Record<string, ApprovalFieldKind>;

  setFormValue: (fieldName: string, value: string) => void;
  setDerivedFormValue: (fieldName: string, value: string) => void;
  hydrateForm: (record: ListingRecord, allFieldNames: string[], approvedFieldName: string) => void;
  loadRecords: (
    tableReference: string,
    tableName?: string,
    force?: boolean,
    options?: {
      combinedMaxRecords?: number;
    },
  ) => Promise<void>;
  loadListingFormatOptions: (force?: boolean) => Promise<void>;
  saveRecord: (
    forceApproved: boolean,
    selectedRecord: ListingRecord,
    tableReference: string,
    tableName: string | undefined,
    actualFieldNames: string[],
    approvedFieldName: string,
    onSuccess: () => void,
    mode?: 'full' | 'approve-only',
    systemFieldValues?: Record<string, unknown>,
  ) => Promise<boolean>;
}
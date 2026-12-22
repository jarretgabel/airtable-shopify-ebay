import type { ApprovalTabViewModel } from '@/app/appTabViewModels';
import { ListingApprovalTab } from '@/components/ListingApprovalTab';
import { checkOptionalEnvOneOf } from '@/config/runtimeEnv';

interface CombinedListingsApprovalTabProps {
  viewModel: ApprovalTabViewModel;
  backToListLabel?: string;
}

const COMBINED_LISTINGS_TABLE_NAME = checkOptionalEnvOneOf(['VITE_RECORDS_COMBINED_LISTINGS_TABLE_NAME', 'VITE_AIRTABLE_COMBINED_LISTINGS_TABLE_NAME']);
const COMBINED_LISTINGS_TABLE_REF = checkOptionalEnvOneOf(['VITE_RECORDS_COMBINED_LISTINGS_TABLE_REF', 'VITE_AIRTABLE_COMBINED_LISTINGS_TABLE_REF']);

export function CombinedListingsApprovalTab({ viewModel, backToListLabel }: CombinedListingsApprovalTabProps) {
  const tableReference = COMBINED_LISTINGS_TABLE_REF;

  return (
    <ListingApprovalTab
      viewModel={viewModel}
      tableReference={tableReference}
      tableName={COMBINED_LISTINGS_TABLE_NAME}
      approvalChannel="combined"
      createShopifyDraftOnApprove
      backToListLabel={backToListLabel}
    />
  );
}

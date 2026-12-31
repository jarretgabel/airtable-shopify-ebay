import { useState } from 'react';
import { BackToolbarButton } from '@/components/app/BackToolbarButton';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { RecordsEmbeddedForm } from '@/components/tabs/RecordsEmbeddedForm';
import { RequestDocumentsPanel } from '@/components/tabs/RequestDocumentsPanel';
import type { ManualIntakeFormLoadResult } from '@/services/manualIntakeForm';

interface UsedGearManualIntakePageProps {
  recordId?: string | null;
  onBackToDirectory?: () => void;
  backToDirectoryLabel?: string;
  eyebrow?: string;
  onCreateSuccess?: (createdRecordIds: string[]) => void;
  onOpenListingDetail?: (recordId: string) => void;
  onItemDeleted?: () => void;
}

export function UsedGearManualIntakePage({
  recordId,
  onBackToDirectory,
  backToDirectoryLabel = 'Back to Intake Directory',
  eyebrow = 'Intake',
  onCreateSuccess,
  onOpenListingDetail,
  onItemDeleted,
}: UsedGearManualIntakePageProps) {
  const [itemTitle, setItemTitle] = useState('');

  const handleLoadResult = (result: ManualIntakeFormLoadResult) => {
    setItemTitle(result.itemTitle);
  };

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow={eyebrow}
        title={recordId ? (itemTitle || 'Intake Record') : 'Create Intake Item'}
        actions={recordId && onBackToDirectory ? (
          <BackToolbarButton label={backToDirectoryLabel} onClick={onBackToDirectory} />
        ) : undefined}
      />

      {recordId ? <RequestDocumentsPanel recordId={recordId} /> : null}

      <RecordsEmbeddedForm
        recordId={recordId}
        onLoadResult={handleLoadResult}
        onCreateSuccess={onCreateSuccess}
        onOpenListingDetail={onOpenListingDetail}
        onItemDeleted={onItemDeleted}
      />
    </AppPageLayout>
  );
}

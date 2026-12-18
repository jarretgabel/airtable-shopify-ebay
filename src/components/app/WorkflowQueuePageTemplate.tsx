import type { ReactNode } from 'react';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';

interface WorkflowQueuePageTemplateProps {
  eyebrow?: string;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function WorkflowQueuePageTemplate({
  eyebrow,
  title,
  actions,
  children,
}: WorkflowQueuePageTemplateProps) {
  return (
    <AppPageLayout>
      <div>
        <WorkflowPageHeader
          eyebrow={eyebrow}
          title={title}
          actions={actions}
        />
      </div>

      {children}
    </AppPageLayout>
  );
}
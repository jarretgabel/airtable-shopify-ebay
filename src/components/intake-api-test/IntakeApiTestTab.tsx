import { WorkflowQueuePageTemplate } from '@/components/app/WorkflowQueuePageTemplate';
import { IntakeApiTestSection } from './IntakeApiTestSection';

// Developer-only page (Intake nav) for exercising POST /api/intake/submissions.
export function IntakeApiTestTab() {
  return (
    <WorkflowQueuePageTemplate eyebrow="Intake" title="Intake API Test">
      <IntakeApiTestSection />
    </WorkflowQueuePageTemplate>
  );
}

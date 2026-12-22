import { CrmDrawer } from '@/components/crm/CrmDrawer';
import { IssueDetailPanel } from '@/components/issues/IssueDetailPanel';
import { SITE_LABELS, STATUS_LABELS } from '@/components/issues/issueLabels';
import type { Issue, IssuePerson } from '@/services/app-api/issues';

/**
 * The issue detail, outside the table/board so it never has to squeeze into a table cell or
 * card — a fixed-width overlay that becomes full width on mobile (#51).
 */
export function IssueDetailDrawer({ issue, me, people, onClose, onChanged }: {
  issue: Issue;
  me: IssuePerson;
  people: IssuePerson[];
  onClose: () => void;
  onChanged: () => void;
}) {
  return (
    <CrmDrawer title={`#${issue.id} ${issue.title}`} subtitle={`${SITE_LABELS[issue.site]} · ${STATUS_LABELS[issue.status]}`} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-5 sm:px-6">
        <IssueDetailPanel id={issue.id} me={me} people={people} onChanged={onChanged} />
      </div>
    </CrmDrawer>
  );
}

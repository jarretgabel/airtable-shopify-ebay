import { useState } from 'react';
import { LoadingSurface } from '@/components/app/StateSurfaces';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { DashboardSectionPanel, StatTile } from '@/components/dashboard/dashboardPrimitives';
import { issueButtonClass as buttonClass } from '@/components/issues/issueClasses';
import { IssueBoardView } from '@/components/issues/IssueBoardView';
import { IssueDetailDrawer } from '@/components/issues/IssueDetailDrawer';
import { IssueFilters } from '@/components/issues/IssueFilters';
import { IssueListTable } from '@/components/issues/IssueListTable';
import { IssueViewSwitch, type IssueView } from '@/components/issues/IssueViewSwitch';
import { NewIssueForm } from '@/components/issues/NewIssueForm';
import { useIssuesList } from '@/hooks/issues/useIssuesList';

export function IssuesTab() {
  const [showForm, setShowForm] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [view, setView] = useState<IssueView>('list');
  const { data, error, filters, load } = useIssuesList();

  const summary = data?.summary;
  const rows = data?.issues ?? [];
  const openIssue = rows.find((issue) => issue.id === openId) ?? null;

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="Utilities" title="Issues" detail="Report bugs, request features and track them to resolution." />
      {error ? <p role="alert" className="m-0 text-sm text-[var(--chip-danger-ink)]">{error}</p> : null}
      {!data && !error ? <LoadingSurface message="Loading issues..." /> : null}
      {data ? (
        <>
          <DashboardSectionPanel id="issues-overview" title="Overview">
            <div className="grid gap-3 sm:grid-cols-4">
              <StatTile label="Open" value={summary?.open ?? 0} />
              <StatTile label="In progress" value={summary?.inProgress ?? 0} />
              <StatTile label="Blocked" value={summary?.blocked ?? 0} />
              <StatTile label="Resolved in 7 days" value={summary?.resolvedLast7Days ?? 0} />
            </div>
            {summary && summary.openByAssignee.length > 0 ? (
              <p className="m-0 text-[0.8rem] text-[var(--muted)]">
                Open by assignee: {summary.openByAssignee.map((row) => `${row.name ?? 'Unassigned'} (${row.open})`).join(', ')}
              </p>
            ) : null}
            <div>
              <button type="button" className={buttonClass} aria-expanded={showForm} onClick={() => setShowForm((value) => !value)}>{showForm ? 'Close form' : 'New issue'}</button>
            </div>
            {showForm ? <NewIssueForm onCreated={() => { setShowForm(false); void load(); }} /> : null}
          </DashboardSectionPanel>

          <DashboardSectionPanel id="issues-list" title="Issues">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <IssueFilters {...filters} />
              <IssueViewSwitch value={view} onChange={setView} />
            </div>
            {view === 'list' ? (
              <IssueListTable rows={rows} openId={openId} onToggle={setOpenId} />
            ) : (
              <IssueBoardView rows={rows} openId={openId} onToggle={setOpenId} onChanged={() => { void load(); }} />
            )}
          </DashboardSectionPanel>
        </>
      ) : null}
      {data && openIssue ? (
        <IssueDetailDrawer issue={openIssue} me={data.me} people={data.people} onClose={() => setOpenId(null)} onChanged={() => { void load(); }} />
      ) : null}
    </AppPageLayout>
  );
}

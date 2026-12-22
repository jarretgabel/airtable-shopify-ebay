import { tabFormControlBaseClass } from '@/components/tabs/uiClasses';
import { KIND_LABELS, SITE_LABELS, STATUS_LABELS } from '@/components/issues/issueLabels';
import type { IssueFiltersState } from '@/hooks/issues/useIssuesList';
import { ISSUE_KINDS, ISSUE_SITES, ISSUE_STATUSES } from '@/services/app-api/issues';

export function IssueFilters({ status, setStatus, kind, setKind, site, setSite, scope, setScope, search, setSearch }: IssueFiltersState) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input className={`${tabFormControlBaseClass} !w-64`} placeholder="Search title, details or #" aria-label="Search issues" value={search} onChange={(event) => setSearch(event.target.value)} />
      <select className={`${tabFormControlBaseClass} !w-auto`} aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="open_all">Not finished</option>
        <option value="all">All statuses</option>
        {ISSUE_STATUSES.map((value) => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}
      </select>
      <select className={`${tabFormControlBaseClass} !w-auto`} aria-label="Type" value={kind} onChange={(event) => setKind(event.target.value)}>
        <option value="">All types</option>
        {ISSUE_KINDS.map((value) => <option key={value} value={value}>{KIND_LABELS[value]}</option>)}
      </select>
      <select className={`${tabFormControlBaseClass} !w-auto`} aria-label="Site" value={site} onChange={(event) => setSite(event.target.value)}>
        <option value="">All sites</option>
        {ISSUE_SITES.map((value) => <option key={value} value={value}>{SITE_LABELS[value]}</option>)}
      </select>
      <select className={`${tabFormControlBaseClass} !w-auto`} aria-label="Who" value={scope} onChange={(event) => setScope(event.target.value as typeof scope)}>
        <option value="all">Everyone</option>
        <option value="assigned">Assigned to me</option>
        <option value="submitted">Submitted by me</option>
      </select>
    </div>
  );
}

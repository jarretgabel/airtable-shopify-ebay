import { useState } from 'react';
import { LoadingSurface } from '@/components/app/StateSurfaces';
import { tabFormControlBaseClass } from '@/components/tabs/uiClasses';
import { issuesAppApi } from '@/services/app-api';
import { IssueScreenshotGallery } from '@/components/issues/IssueScreenshotGallery';
import { issueButtonClass as buttonClass, issueLabelClass as labelClass } from '@/components/issues/issueClasses';
import { cap, dateTime, describeEvent, SITE_LABELS, STATUS_LABELS } from '@/components/issues/issueLabels';
import { useIssueDetail } from '@/hooks/issues/useIssueDetail';
import {
  ISSUE_PRIORITIES, ISSUE_SITES, ISSUE_STATUSES,
  type IssuePerson, type IssuePriority, type IssueSite, type IssueStatus,
} from '@/services/app-api/issues';

export function IssueDetailPanel({ id, me, people, onChanged }: { id: number; me: IssuePerson; people: IssuePerson[]; onChanged: () => void }) {
  const [comment, setComment] = useState('');
  const { detail, error, note, setNote, busy, run, addImages, removeImage, drop, confirmationModal } = useIssueDetail(id, onChanged);

  if (!detail) return error ? <p className="m-0 text-sm text-[var(--muted)]">{error}</p> : <LoadingSurface message="Loading issue..." />;

  const assignees = [me, ...people.filter((person) => person.email.toLowerCase() !== me.email.toLowerCase())];
  const assigneeEmail = detail.assignedTo?.email.toLowerCase() ?? '';
  const known = assignees.some((person) => person.email.toLowerCase() === assigneeEmail);

  return (
    <div className="grid gap-4" {...drop.handlers}>
      {confirmationModal}
      {detail.description ? <p className="m-0 whitespace-pre-wrap text-sm">{detail.description}</p> : <p className="m-0 text-sm text-[var(--muted)]">No details provided.</p>}
      <p className="m-0 text-[0.78rem] text-[var(--muted)]">
        Submitted by {detail.submittedBy.name} on {dateTime.format(new Date(detail.createdAt))}{detail.source === 'assistant' ? ' via the assistant' : ''}
        {detail.area ? ` · ${detail.area}` : ''}
        {detail.resolvedBy && detail.resolvedAt ? ` · ${STATUS_LABELS[detail.status]} by ${detail.resolvedBy.name} on ${dateTime.format(new Date(detail.resolvedAt))}` : ''}
      </p>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className={labelClass}>Status
          <select className={tabFormControlBaseClass} value={detail.status} disabled={busy} onChange={(event) => { void run(() => issuesAppApi.updateIssue(id, { status: event.target.value as IssueStatus })); }}>
            {ISSUE_STATUSES.map((value) => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}
          </select>
        </label>
        <label className={labelClass}>Assigned to
          <select
            className={tabFormControlBaseClass}
            value={assigneeEmail}
            disabled={busy}
            onChange={(event) => {
              const person = assignees.find((candidate) => candidate.email.toLowerCase() === event.target.value);
              void run(() => issuesAppApi.updateIssue(id, { assignedTo: person ?? null }));
            }}
          >
            <option value="">Unassigned</option>
            {!known && detail.assignedTo ? <option value={assigneeEmail}>{detail.assignedTo.name}</option> : null}
            {assignees.map((person) => <option key={person.email} value={person.email.toLowerCase()}>{person.email.toLowerCase() === me.email.toLowerCase() ? `${person.name} (me)` : person.name}</option>)}
          </select>
        </label>
        <label className={labelClass}>Priority
          <select className={tabFormControlBaseClass} value={detail.priority} disabled={busy} onChange={(event) => { void run(() => issuesAppApi.updateIssue(id, { priority: event.target.value as IssuePriority })); }}>
            {ISSUE_PRIORITIES.map((value) => <option key={value} value={value}>{cap(value)}</option>)}
          </select>
        </label>
        <label className={labelClass}>Site
          <select className={tabFormControlBaseClass} value={detail.site} disabled={busy} onChange={(event) => { void run(() => issuesAppApi.updateIssue(id, { site: event.target.value as IssueSite })); }}>
            {ISSUE_SITES.map((value) => <option key={value} value={value}>{SITE_LABELS[value]}</option>)}
          </select>
        </label>
      </div>
      <div className="grid gap-2">
        <label className={labelClass}>Resolution note
          <textarea className={`${tabFormControlBaseClass} min-h-16`} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What was done to resolve it" />
        </label>
        <div><button type="button" className={buttonClass} disabled={busy || note === (detail.resolutionNote ?? '')} onClick={() => { void run(() => issuesAppApi.updateIssue(id, { resolutionNote: note })); }}>Save note</button></div>
      </div>
      <IssueScreenshotGallery images={detail.images} busy={busy} dragActive={drop.dragActive} onAdd={addImages} onRemove={(image) => { void removeImage(image); }} />
      <div className="grid gap-2">
        <h4 className="m-0 text-[0.72rem] uppercase tracking-[0.08em] text-[var(--muted)]">Comments</h4>
        {detail.comments.length === 0 ? <p className="m-0 text-sm text-[var(--muted)]">No comments yet.</p> : detail.comments.map((item) => (
          <p key={item.id} className="m-0 whitespace-pre-wrap text-sm"><strong>{item.author.name}</strong> <span className="text-[0.75rem] text-[var(--muted)]">{dateTime.format(new Date(item.createdAt))}</span><br />{item.body}</p>
        ))}
        <textarea className={`${tabFormControlBaseClass} min-h-16`} aria-label="Add a comment" maxLength={3000} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Add a comment" />
        <div>
          <button type="button" className={buttonClass} disabled={busy || !comment.trim()} onClick={() => { const body = comment; setComment(''); void run(() => issuesAppApi.addIssueComment(id, body)); }}>Comment</button>
        </div>
      </div>
      <details>
        <summary className="cursor-pointer text-[0.78rem] text-[var(--muted)]">History ({detail.events.length})</summary>
        <ul className="mt-2 grid gap-1 pl-4 text-[0.8rem]">
          {detail.events.map((event) => (
            <li key={event.id}>
              {dateTime.format(new Date(event.createdAt))}: {event.actor.name}{' '}
              {describeEvent(event)}
            </li>
          ))}
        </ul>
      </details>
      {error ? <p role="alert" className="m-0 text-sm text-[var(--chip-danger-ink)]">{error}</p> : null}
    </div>
  );
}

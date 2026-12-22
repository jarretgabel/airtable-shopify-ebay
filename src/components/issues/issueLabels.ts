import type { IssueDetail, IssueKind, IssuePriority, IssueSite, IssueStatus } from '@/services/app-api/issues';

export const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });
export const STATUS_LABELS: Record<IssueStatus, string> = { open: 'Open', in_progress: 'In progress', blocked: 'Blocked', resolved: 'Resolved', closed: 'Closed', wont_fix: "Won't fix" };
export const KIND_LABELS: Record<IssueKind, string> = { bug: 'Bug', feature: 'Feature request', question: 'Question' };
export const SITE_LABELS: Record<IssueSite, string> = { rav: 'RAV', stereo_buyers: 'Stereo Buyers', signal_path: 'Signal Path' };
export const PRIORITY_TONE: Record<IssuePriority, string> = { low: 'text-[var(--muted)]', normal: 'text-[var(--ink)]', high: 'text-[var(--chip-warning-ink)]', urgent: 'text-[var(--chip-danger-ink)]' };
export const STATUS_TONE: Record<IssueStatus, string> = { open: 'text-[var(--chip-info-ink)]', in_progress: 'text-[var(--chip-warning-ink)]', blocked: 'text-[var(--chip-danger-ink)]', resolved: 'text-[var(--chip-success-ink)]', closed: 'text-[var(--muted)]', wont_fix: 'text-[var(--muted)]' };

export const cap = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

const eventLabel = (value: string) => STATUS_LABELS[value as IssueStatus] ?? SITE_LABELS[value as IssueSite] ?? value;

export function describeEvent(event: IssueDetail['events'][number]): string {
  if (event.action === 'created') return 'created the issue';
  if (event.action === 'resolution note') return 'updated the resolution note';
  if (event.action === 'screenshot added') return `added screenshot ${event.to ?? ''}`.trim();
  if (event.action === 'screenshot removed') return `removed screenshot ${event.from ?? ''}`.trim();
  return `changed ${event.action}${event.from || event.to ? ` from ${event.from ? eventLabel(event.from) : 'none'} to ${event.to ? eventLabel(event.to) : 'none'}` : ''}`;
}

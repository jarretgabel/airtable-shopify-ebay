import type { InteractionKind } from '@/services/app-api/dashboard';

/**
 * Signal Path CRM: "Log activity" (a call, email, text, visit or note, plus an optional follow-up).
 * Matches Jarret's routes: POST .../interactions { kind, summary } and POST .../follow-ups { dueAt, note },
 * text required and at most 2,000 characters. Saving is off in the local preview (it would write to the shared database).
 */
export const ACTIVITY_KINDS: Array<{ kind: InteractionKind; label: string }> = [
  { kind: 'call', label: 'Call' },
  { kind: 'email', label: 'Email' },
  { kind: 'text', label: 'Text' },
  { kind: 'visit', label: 'Visit' },
  { kind: 'note', label: 'Note' },
];

export const ACTIVITY_TEXT_LIMIT = 2000;

export interface ActivityDraft {
  kind: InteractionKind;
  summary: string;
  followUp: boolean;
  followUpDate: string; // YYYY-MM-DD, the viewer's day
  followUpNote: string;
}

export type ActivityErrors = Partial<Record<'summary' | 'followUpDate' | 'followUpNote', string>>;

function toDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Follow-up defaults to three days out. */
export function newActivityDraft(kind: InteractionKind = 'call', now = new Date()): ActivityDraft {
  const due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3);
  return { kind, summary: '', followUp: false, followUpDate: toDay(due), followUpNote: '' };
}

export function validateActivity(draft: ActivityDraft, now = new Date()): ActivityErrors {
  const errors: ActivityErrors = {};
  const summary = draft.summary.trim();
  if (!summary) errors.summary = 'Say what happened, even one line.';
  else if (summary.length > ACTIVITY_TEXT_LIMIT) errors.summary = `Keep it under ${ACTIVITY_TEXT_LIMIT.toLocaleString('en-US')} characters.`;
  if (draft.followUp) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.followUpDate)) errors.followUpDate = 'Pick a date.';
    else if (draft.followUpDate < toDay(now)) errors.followUpDate = 'Pick today or a later date.';
    const note = draft.followUpNote.trim();
    if (!note) errors.followUpNote = 'Say what to follow up on.';
    else if (note.length > ACTIVITY_TEXT_LIMIT) errors.followUpNote = `Keep it under ${ACTIVITY_TEXT_LIMIT.toLocaleString('en-US')} characters.`;
  }
  return errors;
}

/** The bodies the two existing routes expect; the follow-up is due at 9am on the chosen day, viewer's time. */
export function activityRequests(draft: ActivityDraft): { interaction: { kind: InteractionKind; summary: string }; followUp: { dueAt: string; note: string } | null } {
  const [year, month, day] = draft.followUpDate.split('-').map(Number);
  return {
    interaction: { kind: draft.kind, summary: draft.summary.trim() },
    followUp: draft.followUp ? { dueAt: new Date(year, month - 1, day, 9).toISOString(), note: draft.followUpNote.trim() } : null,
  };
}

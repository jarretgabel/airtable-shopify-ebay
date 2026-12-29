import { addCrmFollowUp, addCrmInteraction, type InteractionKind } from '@/services/app-api/dashboard';

/**
 * Signal Path CRM: "Log activity" (a call, email, text, visit or note, plus an optional follow-up).
 * Matches Jarret's routes: POST .../interactions { kind, summary } and POST .../follow-ups { dueAt, note },
 * text required and at most 2,000 characters.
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

/** 9am on a YYYY-MM-DD day, viewer's time: when a follow-up is due. */
export function dueAtNine(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, 9).toISOString();
}

/** The bodies the two existing routes expect; the follow-up is due at 9am on the chosen day, viewer's time. */
export function activityRequests(draft: ActivityDraft): { interaction: { kind: InteractionKind; summary: string }; followUp: { dueAt: string; note: string } | null } {
  return {
    interaction: { kind: draft.kind, summary: draft.summary.trim() },
    followUp: draft.followUp ? { dueAt: dueAtNine(draft.followUpDate), note: draft.followUpNote.trim() } : null,
  };
}

/**
 * Saves the activity, then the follow-up if one was set. `interactionSaved` skips the activity on a retry,
 * so a failed follow-up never logs the same call twice. Returns which steps are now saved.
 */
export async function saveActivity(contactId: string, draft: ActivityDraft, interactionSaved = false): Promise<{ interactionSaved: boolean }> {
  const { interaction, followUp } = activityRequests(draft);
  if (!interactionSaved) await addCrmInteraction(contactId, interaction.kind, interaction.summary);
  if (followUp) {
    try {
      await addCrmFollowUp(contactId, followUp.dueAt, followUp.note);
    } catch (error) {
      throw Object.assign(error instanceof Error ? error : new Error('Could not save the follow-up.'), { interactionSaved: true });
    }
  }
  return { interactionSaved: true };
}

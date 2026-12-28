/** Signal Path CRM: notes for the team on a lead or deal (#68). They need new columns on interactions, so nothing saves yet. */
import { hasFullAccessRole } from '@/auth/roleAccess';
import type { CrmRecordInteraction } from '@/services/app-api/crm';
import type { AppUser } from '@/stores/auth/authTypes';
import { ACTIVITY_TEXT_LIMIT } from './activityForm';

export interface Teammate { name: string; email: string }

/** People a note can mention: everyone who can open leads and deals, except the person writing. */
export function mentionable(users: AppUser[], currentUserId: string | null): Teammate[] {
  return users.filter((user) => user.id !== currentUserId && user.email && hasFullAccessRole(user.role))
    .map((user) => ({ name: user.name.trim() || user.email, email: user.email }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Important notes first, then newest first. */
export function sortNotes(interactions: CrmRecordInteraction[]): CrmRecordInteraction[] {
  return interactions.filter((item) => item.kind === 'note')
    .sort((a, b) => Number(b.important) - Number(a.important) || Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
}

/** The name for an email, or the email itself for someone no longer on the team list. */
export function personName(users: AppUser[], email: string): string {
  const wanted = email.trim().toLowerCase();
  return users.find((user) => user.email.trim().toLowerCase() === wanted)?.name.trim() || email;
}

export interface NoteDraft { text: string; important: boolean; mentions: string[] }
export const emptyNote = (): NoteDraft => ({ text: '', important: false, mentions: [] });

export function validateNote(draft: NoteDraft): { text?: string } {
  const text = draft.text.trim();
  if (!text) return { text: 'Write the note first.' };
  return text.length > ACTIVITY_TEXT_LIMIT ? { text: `Keep it under ${ACTIVITY_TEXT_LIMIT.toLocaleString('en-US')} characters.` } : {};
}

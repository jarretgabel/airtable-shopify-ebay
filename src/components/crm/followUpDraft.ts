/** Signal Path CRM: a follow-up reminder on a deal or lead (#105): its form, and where it opens. */
import type { CrmNewFollowUp } from '@/services/app-api/crm';
import { ACTIVITY_TEXT_LIMIT, dueAtNine } from './activityForm';
import { CRM_CONTACTS_PATH } from './contactProfile';
import { dealPath } from './deals';
import type { FollowUpRow } from './followUpList';
import { leadPath } from './leads';
import { todayIso } from './pickups';

export interface FollowUpDraft { /** YYYY-MM-DD, the viewer's day. */ day: string; note: string; owner: string }

/** Three days out, like the follow-up in Log activity. */
export function newFollowUpDraft(owner: string, now = new Date()): FollowUpDraft {
  return { day: todayIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3)), note: '', owner };
}

export function validateFollowUp(draft: FollowUpDraft, now = new Date()): { day?: string; note?: string } {
  const errors: { day?: string; note?: string } = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.day)) errors.day = 'Pick a date.';
  else if (draft.day < todayIso(now)) errors.day = 'Pick today or a later date.';
  const note = draft.note.trim();
  if (!note) errors.note = 'Say what to follow up on.';
  else if (note.length > ACTIVITY_TEXT_LIMIT) errors.note = `Keep it under ${ACTIVITY_TEXT_LIMIT.toLocaleString('en-US')} characters.`;
  return errors;
}

export const followUpInput = (draft: FollowUpDraft): CrmNewFollowUp => ({ dueAt: dueAtNine(draft.day), note: draft.note.trim(), owner: draft.owner || null });

/** The deal it is about, else the lead, else the person. */
export function followUpPath(row: FollowUpRow): string {
  if (row.dealId) return dealPath(row.dealId);
  return row.leadKey ? leadPath(row.leadKey) : `${CRM_CONTACTS_PATH}/${encodeURIComponent(row.contactId ?? '')}`;
}

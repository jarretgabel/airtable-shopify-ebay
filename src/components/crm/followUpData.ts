import { crmAppApi } from '@/services/app-api';
import { dueWithin, fromDue, type FollowUpRow } from './followUpList';

/** The most the server returns at once, soonest first. */
export const FOLLOW_UP_LIMIT = 200;

/** Every open follow-up that is late, due, or due within `days`, on a contact, lead or deal. `partial` means the furthest ones may be missing. */
export async function loadOpenFollowUps(days: number): Promise<{ rows: FollowUpRow[]; partial: boolean }> {
  // One day extra, so the last day is whole in the viewer's time zone.
  const rows = fromDue(await crmAppApi.getCrmDueFollowUps(days + 1));
  return { rows: dueWithin(rows, new Date(), days), partial: rows.length >= FOLLOW_UP_LIMIT };
}

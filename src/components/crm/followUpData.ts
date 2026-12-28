import { crmAppApi } from '@/services/app-api';
import type { CrmContactDetail, CrmContactRow } from '@/services/app-api/crm';
import { fromDue, upcomingFromDetails, type FollowUpRow } from './followUpList';

/** How many contacts with open follow-ups we read to find the ones coming up (one request each). */
export const UPCOMING_CONTACT_LIMIT = 20;

async function loadDetails(contactIds: string[]): Promise<{ details: CrmContactDetail[]; failed: number }> {
  const details: CrmContactDetail[] = [];
  let failed = 0;
  // Small batches: the shared database times out under load.
  for (let index = 0; index < contactIds.length; index += 4) {
    const batch = await Promise.allSettled(contactIds.slice(index, index + 4).map((id) => crmAppApi.getCrmContact(id)));
    for (const result of batch) {
      if (result.status === 'fulfilled') details.push(result.value);
      else failed += 1;
    }
  }
  return { details, failed };
}

/** Every open follow-up that is late, due, or due within `days`. `partial` means some coming up may be missing. */
export async function loadOpenFollowUps(days: number): Promise<{ rows: FollowUpRow[]; contacts: CrmContactRow[]; partial: boolean }> {
  const [due, contacts] = await Promise.all([crmAppApi.getCrmDueFollowUps(), crmAppApi.listCrmContacts('', 200)]);
  const withOpen = contacts.filter((contact) => contact.openFollowUps > 0).map((contact) => contact.id);
  const { details, failed } = await loadDetails(withOpen.slice(0, UPCOMING_CONTACT_LIMIT));
  return {
    rows: [...fromDue(due), ...upcomingFromDetails(details, new Date(), days)],
    contacts,
    partial: failed > 0 || withOpen.length > UPCOMING_CONTACT_LIMIT,
  };
}

import type { CrmDeal, DealStage, DealTrack } from './crm';
import { patchJson, postJson } from './http';

/** What the deal form edits. Money is whole cents and `owner` is a teammate's email. */
export interface CrmDealFields {
  track: DealTrack;
  stage: DealStage;
  /** Needed when the stage is lost or unqualified. */
  closeReason: string | null;
  title: string;
  valueCents: number | null;
  expectedOn: string | null;
  contactId: string | null;
  personName: string | null;
  owner: string | null;
  nextStep: string | null;
  source: string | null;
  notes: string | null;
}

export interface CrmNewDeal extends CrmDealFields {
  email: string | null;
  phone: string | null;
  inquiryId: string | null;
  itemRecordIds: string[];
  /** The lead it is made from, by id or quote request key. That lead is marked as made into a deal in the same save. */
  leadKey?: string;
}

const DEALS = '/api/dashboard/crm/deals';

export async function addCrmDeal(deal: CrmNewDeal): Promise<CrmDeal> {
  return (await postJson<{ deal: CrmDeal }>(DEALS, deal)).deal;
}

export async function updateCrmDeal(id: string, changes: Partial<CrmDealFields>): Promise<CrmDeal> {
  return (await patchJson<{ deal: CrmDeal }>(`${DEALS}/${encodeURIComponent(id)}`, changes)).deal;
}

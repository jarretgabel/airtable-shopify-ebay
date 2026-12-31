import { postJson } from './http';
import { listOr404 } from './optionalList';

export type TriageFeedback = 'agree' | 'not-junk';
export type TriageReason = 'wanted' | 'unsure' | 'not-hi-fi' | 'low-value' | 'mass-market' | 'poor-condition' | 'too-niche' | 'not-a-lead';

/** What the hourly AI check made of one quote request (#101). Advice only: the lead itself never changes. */
export interface CrmLeadTriage {
  submissionKey: string;
  likelyJunk: boolean;
  /** The main cause of the score. Missing until the backend that sends it is deployed. */
  reason?: TriageReason | null;
  explanation: string | null;
  checkedAt: string;
  feedback: TriageFeedback | null;
}

export function listCrmLeadTriage(): Promise<{ ready: boolean; rows: CrmLeadTriage[] }> {
  return listOr404<CrmLeadTriage>('/api/dashboard/crm/lead-triage', 'triage');
}

/** Null takes the answer back. */
export async function saveCrmTriageFeedback(leadKey: string, feedback: TriageFeedback | null): Promise<CrmLeadTriage> {
  return (await postJson<{ triage: CrmLeadTriage }>(`/api/dashboard/crm/leads/${encodeURIComponent(leadKey)}/triage-feedback`, { feedback })).triage;
}

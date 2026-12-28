import { create } from 'zustand';
import type { LeadCounts } from '@/components/crm/leads';

interface CrmLeadCountsState {
  counts: LeadCounts | null;
  setCounts: (counts: LeadCounts) => void;
}

/** How many leads sit in each view. The Leads page fills it, so the CRM menu can show the same numbers without its own request. */
export const useCrmLeadCountsStore = create<CrmLeadCountsState>((set) => ({
  counts: null,
  setCounts: (counts) => set({ counts }),
}));

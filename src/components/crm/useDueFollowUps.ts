import { useEffect, useState } from 'react';
import { getCrmDueFollowUps, type CrmDueFollowUp } from '@/services/app-api/dashboard';
import { daysLate } from './followUpList';

/**
 * Open follow-ups that are due today or late, for the sidebar badge and the Today home.
 * One shared request for every caller, refreshed every 5 minutes; a failed or refused request counts as none.
 */
const REFRESH_MS = 5 * 60 * 1000;

let cache: { at: number; rows: CrmDueFollowUp[] } | null = null;
let inFlight: Promise<CrmDueFollowUp[]> | null = null;
const listeners = new Set<(rows: CrmDueFollowUp[]) => void>();

function load(force = false): Promise<CrmDueFollowUp[]> {
  if (!force && cache && Date.now() - cache.at < REFRESH_MS) return Promise.resolve(cache.rows);
  if (!inFlight) {
    inFlight = getCrmDueFollowUps()
      .catch(() => [] as CrmDueFollowUp[])
      .then((rows) => {
        cache = { at: Date.now(), rows };
        inFlight = null;
        listeners.forEach((listener) => listener(rows));
        return rows;
      });
  }
  return inFlight;
}

/** Call after adding or closing a follow-up, so the counts don't wait for the next refresh. */
export function refreshDueFollowUps(): void {
  void load(true);
}

export interface DueFollowUpCounts {
  total: number;
  late: number;
  today: number;
}

export function countDue(rows: CrmDueFollowUp[], now: Date): DueFollowUpCounts {
  const late = rows.filter((row) => daysLate(row.dueAt, now) > 0).length;
  return { total: rows.length, late, today: rows.length - late };
}

/** `enabled` false (no CRM access) skips the request and returns null. */
export function useDueFollowUps(enabled: boolean): DueFollowUpCounts | null {
  const [rows, setRows] = useState<CrmDueFollowUp[] | null>(() => (enabled && cache ? cache.rows : null));

  useEffect(() => {
    if (!enabled) return;
    listeners.add(setRows);
    void load();
    const timer = window.setInterval(() => { void load(true); }, REFRESH_MS);
    return () => {
      listeners.delete(setRows);
      window.clearInterval(timer);
    };
  }, [enabled]);

  return enabled && rows ? countDue(rows, new Date()) : null;
}

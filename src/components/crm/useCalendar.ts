import { useEffect, useState } from 'react';
import { crmAppApi } from '@/services/app-api';
import { buildEvents, CALENDAR_DAYS_AHEAD, KIND_LABELS, type CalendarEvent, type CalendarKind } from './calendar';
import { loadOpenFollowUps } from './followUpData';

export interface CalendarData {
  events: CalendarEvent[];
  /** Kinds with no table yet, so an empty calendar never reads as "nothing on". */
  missing: CalendarKind[];
  partial: boolean;
}

export function useCalendar(enabled: boolean, attempt: number): { data: CalendarData | null; failed: boolean } {
  const [data, setData] = useState<CalendarData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setData(null);
    setFailed(false);
    Promise.all([loadOpenFollowUps(CALENDAR_DAYS_AHEAD), crmAppApi.listCrmPickups(), crmAppApi.listCrmDeals()])
      .then(([followUps, pickups, deals]) => {
        if (cancelled) return;
        const ready: Record<CalendarKind, boolean> = { 'follow-up': true, pickup: pickups.ready, deal: deals.ready };
        setData({
          events: buildEvents({
            followUps: followUps.rows, names: new Map(followUps.contacts.map((contact) => [contact.id, contact.name])), pickups: pickups.rows, deals: deals.deals,
          }),
          missing: (Object.keys(KIND_LABELS) as CalendarKind[]).filter((kind) => !ready[kind]),
          partial: followUps.partial,
        });
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [enabled, attempt]);

  return { data, failed };
}

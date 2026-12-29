import { useCallback, useEffect, useState } from 'react';
import { crmAppApi } from '@/services/app-api';
import type { CrmRecordFollowUp, CrmRecordImage, CrmRecordInteraction, CrmRecordKind } from '@/services/app-api/crm';

/** undefined while loading, null when it could not load. `ready` is false until the app has somewhere to keep them. */
export type Extra<T> = { ready: boolean; rows: T[] } | null | undefined;
export interface RecordExtras { notes: Extra<CrmRecordInteraction>; images: Extra<CrmRecordImage>; followUps: Extra<CrmRecordFollowUp> }

const LOADING: RecordExtras = { notes: undefined, images: undefined, followUps: undefined };

/** What the team has added to one lead or deal. Notes, photos and follow-ups load on their own, so one failing never hides the others. */
export function useRecordExtras(kind: CrmRecordKind, id: string | null): RecordExtras & { showSaved: (next: Partial<RecordExtras>) => void } {
  const [loaded, setLoaded] = useState<RecordExtras & { key: string }>({ key: '', ...LOADING });
  const key = `${kind}:${id ?? ''}`;

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const patch = (next: Partial<RecordExtras>) => { if (!cancelled) setLoaded((current) => ({ ...current, ...next })); };
    setLoaded({ key, ...LOADING });
    crmAppApi.listCrmRecordInteractions(kind, id).then((notes) => patch({ notes })).catch(() => patch({ notes: null }));
    crmAppApi.listCrmRecordImages(kind, id).then((images) => patch({ images })).catch(() => patch({ images: null }));
    crmAppApi.listCrmRecordFollowUps(kind, id).then((followUps) => patch({ followUps })).catch(() => patch({ followUps: null }));
    return () => { cancelled = true; };
  }, [kind, id, key]);

  /** Shows what a save returned, unless the page has moved on to another record. */
  const showSaved = useCallback((next: Partial<RecordExtras>) => setLoaded((current) => (current.key === key ? { ...current, ...next } : current)), [key]);

  // Never show the last lead's notes while the next one loads.
  return loaded.key === key ? { ...loaded, showSaved } : { ...LOADING, showSaved };
}

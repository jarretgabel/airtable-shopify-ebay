import { useEffect, useState, type ReactNode } from 'react';
import { CompactIconActionButton } from '@/components/app/CompactIconActionButton';
import { getWorkflowStatusChipClasses } from '@/components/app/workflowStatusChips';
import { getRecordPhotoUrls, getRecordThumbnailUrl } from '@/services/recordPhotos';
import { displayInventoryValue, getInventoryDirectorySku, getInventoryDirectoryStatus } from '@/services/inventoryDirectory';
import type { AirtableRecord } from '@/types/airtable';

/** displayInventoryValue shows "N/A" for an empty field; treat that as empty here. */
function realValue(value: string): string {
  return value && value !== 'N/A' ? value : '';
}

function PhotoOrPlaceholder({ src, alt, className, emptyLabel }: { src: string | null; alt: string; className: string; emptyLabel?: string }): ReactNode {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = Boolean(src) && failedSrc === src;
  const shownSrc = failed ? null : src;
  const label = failed ? 'Photo unavailable' : emptyLabel;
  return (
    <div className={`relative overflow-hidden bg-[radial-gradient(circle_at_50%_40%,rgba(200,148,100,0.16),transparent_70%)] ${className}`}>
      {shownSrc ? (
        <img src={shownSrc} alt={alt} loading="lazy" onError={() => setFailedSrc(shownSrc)} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[var(--muted)]">
          <svg viewBox="0 0 24 24" className="h-7 w-7 opacity-60" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M4 8h3l2-3h6l2 3h3v12H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" />
          </svg>
          {label ? <span className="text-[0.68rem] uppercase tracking-[0.12em]">{label}</span> : null}
        </div>
      )}
    </div>
  );
}

interface CardsProps {
  records: AirtableRecord[];
  selectedId: string | null;
  getItemLabel: (record: AirtableRecord) => string;
  getSourceLabel: (record: AirtableRecord) => string;
  getIntakeLabel: (record: AirtableRecord) => string;
  onOpen: (record: AirtableRecord) => void;
}

/** Signal Path photo-first item cards (from the Gallery direction). */
export function InventoryPhotoCards({ records, selectedId, getItemLabel, getSourceLabel, getIntakeLabel, onOpen }: CardsProps): ReactNode {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
      {records.map((record) => {
        const label = displayInventoryValue(getItemLabel(record)) || 'Untitled item';
        const status = displayInventoryValue(getInventoryDirectoryStatus(record.fields)) || 'Unknown';
        const sku = realValue(displayInventoryValue(getInventoryDirectorySku(record.fields)));
        const selected = record.id === selectedId;
        return (
          <button
            key={record.id}
            type="button"
            onClick={() => onOpen(record)}
            aria-pressed={selected}
            className={`group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-[var(--panel)] text-left transition hover:-translate-y-0.5 hover:border-[var(--accent)]/60 ${selected ? 'border-[var(--accent)] shadow-[0_0_0_1px_var(--accent)]' : 'border-[var(--line)]'}`}
          >
            <PhotoOrPlaceholder src={getRecordThumbnailUrl(record)} alt={label} className="aspect-[4/3] w-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3">
              <span className={`${getWorkflowStatusChipClasses(status)} max-w-full self-start overflow-hidden text-ellipsis whitespace-nowrap`} title={status}>{status}</span>
              <span className="line-clamp-2 text-sm font-semibold leading-snug text-[var(--ink)]">{label}</span>
              <span className="mt-auto flex items-center justify-between gap-2 text-[0.72rem] text-[var(--muted)]">
                <span className="truncate">{sku ? `SKU ${sku}` : realValue(getSourceLabel(record)) || 'No SKU yet'}</span>
                <span className="shrink-0">{getIntakeLabel(record)}</span>
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

interface PanelProps {
  record: AirtableRecord;
  itemLabel: string;
  sourceLabel: string;
  intakeLabel: string;
  nextStepLabel: string | null;
  onNextStep?: () => void;
  secondaryLabel: string | null;
  onSecondary?: () => void;
  openLabel: string;
  onOpen: () => void;
  onClose: () => void;
  /** Loads the full record (with photos) when the panel opens; the list itself doesn't carry photos. */
  loadRecord?: (recordId: string) => Promise<AirtableRecord>;
}

const DETAIL_FIELDS = ['Make', 'Model', 'Component Type', 'Item Title'] as const;

/** Signal Path side panel (from the Studio Console direction): the item's photo, key facts and its next step. Read-only. */
export function InventoryItemPanel({
  record, itemLabel, sourceLabel, intakeLabel, nextStepLabel, onNextStep, secondaryLabel, onSecondary, openLabel, onOpen, onClose, loadRecord,
}: PanelProps): ReactNode {
  const [photos, setPhotos] = useState<string[] | null>(() => {
    const own = getRecordPhotoUrls(record, 800);
    return own.length > 0 || !loadRecord ? own : null;
  });
  const [photoIndex, setPhotoIndex] = useState(0);

  useEffect(() => {
    setPhotoIndex(0);
    const own = getRecordPhotoUrls(record, 800);
    if (own.length > 0 || !loadRecord) { setPhotos(own); return; }
    let cancelled = false;
    setPhotos(null);
    loadRecord(record.id)
      .then((full) => { if (!cancelled) setPhotos(getRecordPhotoUrls(full, 800)); })
      .catch(() => { if (!cancelled) setPhotos([]); });
    return () => { cancelled = true; };
  }, [record, loadRecord]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const status = displayInventoryValue(getInventoryDirectoryStatus(record.fields)) || 'Unknown';
  const sku = realValue(displayInventoryValue(getInventoryDirectorySku(record.fields)));
  const facts: Array<[string, string]> = [
    ['SKU', sku || 'Not assigned'],
    ['Source', realValue(sourceLabel) || '—'],
    ['Intake', intakeLabel],
    ...DETAIL_FIELDS.map((field) => [field, realValue(displayInventoryValue(record.fields[field]))] as [string, string]).filter(([, value]) => Boolean(value)),
    ['Photos', photos === null ? 'Loading…' : photos.length ? String(photos.length) : 'None yet'],
  ];

  return (
    <>
      <button type="button" aria-label="Close item panel" className="fixed inset-0 z-[60] cursor-default bg-black/30 lg:bg-transparent" onClick={onClose} data-export-ignore="true" />
      <aside
        role="dialog"
        aria-label={itemLabel}
        data-export-ignore="true"
        className="fixed inset-y-0 right-0 z-[70] flex w-full max-w-[26rem] flex-col border-l border-[var(--line)] bg-[var(--panel)] shadow-[-24px_0_60px_rgba(0,0,0,0.4)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] px-6 pb-4 pt-6">
          <div className="min-w-0">
            <span className={`${getWorkflowStatusChipClasses(status)}`}>{status}</span>
            <h3 className="font-display mt-3 text-[1.9rem] font-normal leading-[1.05] text-[var(--heading-ink)]">{itemLabel}</h3>
          </div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-md border border-[var(--line)] px-2 py-1 text-xs text-[var(--muted)] hover:text-[var(--ink)]">Esc</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <PhotoOrPlaceholder src={photos?.[photoIndex] ?? null} alt={itemLabel} emptyLabel={photos === null ? 'Loading photos…' : 'No photo yet'} className="aspect-[4/3] w-full rounded-xl border border-[var(--line)]" />
          {photos && photos.length > 1 ? (
            <div className="mt-2 grid grid-cols-5 gap-1.5">
              {photos.slice(0, 10).map((url, index) => (
                <button key={url} type="button" onClick={() => setPhotoIndex(index)} aria-label={`Photo ${index + 1}`} className={`aspect-square overflow-hidden rounded-md border ${index === photoIndex ? 'border-[var(--accent)]' : 'border-[var(--line)] opacity-70 hover:opacity-100'}`}>
                  <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          ) : null}
          <dl className="mt-5 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2.5 text-sm">
            {facts.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-[var(--muted)]">{label}</dt>
                <dd className="m-0 min-w-0 break-words font-medium text-[var(--ink)]">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-[var(--line)] px-6 py-4">
          {nextStepLabel && onNextStep ? (
            <button type="button" onClick={onNextStep} className="inline-flex flex-1 items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110">{nextStepLabel}</button>
          ) : null}
          {secondaryLabel && onSecondary ? (
            <CompactIconActionButton label={secondaryLabel} variant="small-secondary" icon="edit" onClick={onSecondary} />
          ) : null}
          <button type="button" onClick={onOpen} className="inline-flex flex-1 items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]">{openLabel}</button>
        </div>
      </aside>
    </>
  );
}

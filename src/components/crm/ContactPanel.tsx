import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getWorkflowStatusChipClasses } from '@/components/app/workflowStatusChips';
import { crmAppApi } from '@/services/app-api';
import type { CrmContactDetail } from '@/services/app-api/crm';
import { buildTimeline, displayName, formatDay, formatMoney, initials, itemLabel, type DirectoryEntry } from './contactDirectory';
import { ContactTypeChips } from './ContactTypeChips';
import { LogActivityForm } from './LogActivityForm';
import { ContactProfileForm } from './ContactProfileForm';
import { contactInput, draftFromContact, emailLock, formatPhone, profilePath, type ContactProfileDraft } from './contactProfile';

interface ContactPanelProps {
  entry: DirectoryEntry;
  onClose: () => void;
  onOpenItem: (search: string) => void;
  /** After the profile saves: the contact's id, which is new for someone who had only bought from us. */
  onSaved: (contactId: string) => Promise<void>;
}

const EVENT_DOT: Record<string, string> = {
  purchase: 'bg-[var(--chip-success-ink)]',
  interaction: 'bg-[var(--accent)]',
  'follow-up': 'bg-[var(--chip-warning-ink)]',
};

/** Signal Path CRM: a person at a glance, opened from the Contacts list. */
export function ContactPanel({ entry, onClose, onOpenItem, onSaved }: ContactPanelProps) {
  const [detail, setDetail] = useState<CrmContactDetail | null>(null);
  const [loading, setLoading] = useState(Boolean(entry.contactId));
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'edit' | 'log'>('view');
  const [reloadKey, setReloadKey] = useState(0);
  const navigate = useNavigate();
  const fullProfile = profilePath(entry);

  useEffect(() => {
    setDetail(null);
    setError(null);
    setMode('view');
    if (!entry.contactId) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    crmAppApi.getCrmContact(entry.contactId)
      .then((result) => { if (!cancelled) setDetail(result); })
      .catch(() => { if (!cancelled) setError('Could not load this contact. Try again in a moment.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [entry.contactId, reloadKey]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const name = displayName(entry);
  const profileDraft = useMemo(() => draftFromContact(entry, detail), [entry, detail]);
  const saveProfile = async (draft: ContactProfileDraft) => {
    const input = contactInput(draft);
    const { contactId } = entry.contactId ? await crmAppApi.updateCrmContact(entry.contactId, input) : await crmAppApi.addCrmContact(input);
    // It is saved by now, so a list that won't reload is not a failed save.
    await onSaved(contactId).catch(() => undefined);
    setMode('view');
    setReloadKey((value) => value + 1);
  };
  const timeline = buildTimeline(detail, entry.buyer);
  const phone = detail?.contact.phone ?? entry.buyer?.phone ?? null;
  const facts: Array<[string, string]> = [
    ['Email', entry.email || '—'],
    ['Phone', phone ? formatPhone(phone) : '—'],
    ['Location', detail?.contact.location || entry.location || '—'],
    ['Sold to us', entry.soldCount ? `${entry.soldCount} item${entry.soldCount === 1 ? '' : 's'}` : '—'],
    ['Bought', entry.boughtCount ? `${entry.boughtCount} item${entry.boughtCount === 1 ? '' : 's'} · ${formatMoney(entry.spent)}` : '—'],
    ['Mailing list', detail ? (detail.contact.mailingListOptIn ? 'Opted in' : 'No') : '—'],
  ];

  return (
    <>
      <button type="button" aria-label="Close contact panel" className="fixed inset-0 z-[60] cursor-default bg-black/30 lg:bg-transparent" onClick={onClose} data-export-ignore="true" />
      <aside
        role="dialog"
        aria-label={name}
        data-export-ignore="true"
        className="fixed inset-y-0 right-0 z-[70] flex w-full max-w-[28rem] flex-col border-l border-[var(--line)] bg-[var(--panel)] shadow-[-24px_0_60px_rgba(0,0,0,0.4)]"
      >
        <div className="flex flex-col-reverse gap-3 border-b border-[var(--line)] px-5 pb-5 pt-5 sm:flex-row sm:items-start sm:justify-between sm:px-6 sm:pt-6">
          <div className="flex min-w-0 items-start gap-4">
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft-bg)] text-sm font-bold text-[var(--accent)]">{initials(entry)}</span>
            <div className="min-w-0">
              <h3 className="font-display m-0 text-[1.45rem] font-normal leading-[1.08] text-[var(--heading-ink)] [overflow-wrap:anywhere] sm:text-[1.75rem]">{name}</h3>
              <div className="mt-2">{mode !== 'view' ? <span className="text-sm text-[var(--muted)]">{mode === 'edit' ? 'Editing profile' : 'Log activity'}</span> : <ContactTypeChips types={entry.types} />}</div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
            {fullProfile ? (
              <button type="button" onClick={() => navigate(fullProfile)} className="rounded-md border border-[var(--line)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)]">Full profile →</button>
            ) : null}
            <button type="button" onClick={onClose} className="rounded-md border border-[var(--line)] px-2 py-1 text-xs text-[var(--muted)] hover:text-[var(--ink)]">Esc</button>
          </div>
        </div>

        {mode === 'edit' ? <ContactProfileForm initial={profileDraft} emailLocked={emailLock(entry)} onSave={saveProfile} onCancel={() => setMode('view')} /> : mode === 'log' ? <LogActivityForm contactId={entry.contactId ?? null} onCancel={() => setMode('view')} onSaved={() => { setMode('view'); setReloadKey((value) => value + 1); }} /> : (
        <>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <dl className="m-0 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2.5 text-sm">
            {facts.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-[var(--muted)]">{label}</dt>
                <dd className="m-0 min-w-0 break-words font-medium text-[var(--ink)]">{value}</dd>
              </div>
            ))}
          </dl>

          {error ? <p className="mt-5 rounded-lg border border-[var(--line)] px-3 py-2 text-sm text-[var(--muted)]">{error}</p> : null}

          <h4 data-own-color className="mb-3 mt-7 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">Timeline</h4>
          {loading ? (
            <p className="m-0 text-sm text-[var(--muted)]">Loading history…</p>
          ) : timeline.length === 0 ? (
            <p className="m-0 text-sm text-[var(--muted)]">No notes, follow-ups or purchases yet.</p>
          ) : (
            <ol className="m-0 list-none space-y-4 border-l border-[var(--line)] p-0 pl-5">
              {timeline.map((event) => (
                <li key={event.id} className="relative">
                  <span className={`absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-[var(--panel)] ${EVENT_DOT[event.kind]}`} aria-hidden="true" />
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-sm font-semibold text-[var(--ink)]">{event.title}</span>
                    <span className="text-xs text-[var(--muted)]">{formatDay(event.at)}</span>
                  </div>
                  {event.detail ? <p className="m-0 mt-0.5 text-sm leading-relaxed text-[var(--muted)]">{event.detail}</p> : null}
                </li>
              ))}
            </ol>
          )}

          {detail && detail.items.length > 0 ? (
            <>
              <h4 data-own-color className="mb-3 mt-7 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">
                Gear sold to us ({detail.items.length})
              </h4>
              <ul className="m-0 list-none divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] p-0">
                {detail.items.map((item, index) => {
                  const label = itemLabel(item.make, item.model) || item.sku || 'Item';
                  const search = item.sku || label;
                  return (
                    <li key={`${item.recordId ?? 'item'}-${index}`}>
                      <button
                        type="button"
                        onClick={() => onOpenItem(search)}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-[var(--panel-soft)]"
                        title="Open in the Workflow Hub"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-[var(--ink)]">{label}</span>
                          <span className="block text-xs text-[var(--muted)]">{item.sku ? `SKU ${item.sku}` : 'No SKU yet'}</span>
                        </span>
                        {item.status ? <span className={`shrink-0 ${getWorkflowStatusChipClasses(item.status)}`}>{item.status}</span> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] px-5 py-4 sm:flex sm:flex-wrap sm:px-6">
          {entry.email ? (
            <a href={`mailto:${entry.email}`} className="inline-flex flex-1 items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] no-underline hover:brightness-110">Email</a>
          ) : null}
          {phone ? (
            <a href={`tel:${phone}`} className="inline-flex flex-1 items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]">Call</a>
          ) : null}
          <button
            type="button"
            onClick={() => setMode('log')}
            className="inline-flex flex-1 items-center justify-center whitespace-nowrap rounded-lg border border-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-bg)]"
          >
            Log activity
          </button>
          <button
            type="button"
            onClick={() => setMode('edit')}
            disabled={loading || Boolean(error)}
            className="inline-flex flex-1 items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-50"
          >
            Edit profile
          </button>
        </div>
        </>
        )}
      </aside>
    </>
  );
}

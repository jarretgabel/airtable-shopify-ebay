import type { WantStatus } from '@/services/app-api/crm';
import { CrmDrawer } from './CrmDrawer';
import { formatDay } from './contactDirectory';
import { DetailList, FilterChips, PanelHeading } from './pageParts';
import { formatCents } from './pipeline';
import { mailtoHref } from './savedReplies';
import { useSave } from './useSave';
import { WANT_STATUS_LABELS, wantEmail, wantLabel, type WantMatch } from './wantList';

const WANT_STATUSES: WantStatus[] = ['open', 'told', 'closed'];
const footerButton = 'inline-flex flex-1 items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';

/** One want: who it is for, what fits in stock, and one click for where it has got to. */
export function WantPanel({ match, senderName, onStatus, onEdit, onClose }: {
  match: WantMatch; senderName: string; onStatus: (status: WantStatus) => Promise<void>; onEdit: () => void; onClose: () => void;
}) {
  const { saving, error, run } = useSave();
  const { want } = match;
  const email = want.contactEmail;
  const button = 'inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
  return (
    <CrmDrawer title={wantLabel(want)} subtitle={want.contactName ?? want.contactEmail ?? 'Unknown customer'} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
        <div className="space-y-2" aria-busy={saving}>
          <FilterChips
            label="Want status"
            value={want.status}
            onChange={(status) => { if (status !== want.status) void run(() => onStatus(status)); }}
            options={WANT_STATUSES.map((value) => ({ value, label: WANT_STATUS_LABELS[value] }))}
          />
          {error ? <p role="alert" className="m-0 text-sm text-[var(--chip-danger-ink)]">{error}</p> : null}
        </div>
        <DetailList rows={[
          ['Budget', want.maxPriceCents === null ? 'Not given' : `Up to ${formatCents(want.maxPriceCents)}`],
          ['Email', want.contactEmail ?? '—'],
          ['Phone', want.contactPhone ?? '—'],
          ['Waiting since', formatDay(want.createdAt)],
        ]} />
        {want.status !== 'open' ? null : <section>
          <PanelHeading>In stock now</PanelHeading>
          {match.items.length === 0 ? <p className="m-0 text-sm text-[var(--muted)]">Nothing live on the store fits yet.</p> : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {match.items.map((item) => {
                const draft = wantEmail(want, item, senderName);
                const over = want.maxPriceCents !== null && item.priceCents !== null && item.priceCents > want.maxPriceCents;
                return (
                  <li key={item.id} className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3">
                    <span className="block text-sm font-semibold text-[var(--ink)]">{item.title}</span>
                    <span className={`block text-xs ${over ? 'text-[var(--chip-warning-ink)]' : 'text-[var(--muted)]'}`}>{formatCents(item.priceCents)}{over ? ' · over their budget' : ''}</span>
                    <span className="mt-2 flex flex-wrap gap-2">
                      {email ? <a href={mailtoHref(email, draft.subject, draft.body)} className={`${button} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)]`}>Tell them</a> : null}
                      {item.url ? <a href={item.url} target="_blank" rel="noreferrer noopener" className={button}>View on store</a> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>}
        {want.notes ? (
          <section>
            <PanelHeading>Notes</PanelHeading>
            <p className="m-0 whitespace-pre-wrap text-sm text-[var(--ink)]">{want.notes}</p>
          </section>
        ) : null}
      </div>
      <div className="flex gap-2 border-t border-[var(--line)] px-5 py-4 sm:px-6">
        {want.contactPhone ? <a href={`tel:${want.contactPhone.replace(/[^\d+]/g, '')}`} className={footerButton}>Call</a> : null}
        <button type="button" onClick={onEdit} className={footerButton}>Edit want</button>
      </div>
    </CrmDrawer>
  );
}

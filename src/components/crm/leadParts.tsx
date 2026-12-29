import { useState, type ReactNode } from 'react';
import { audiogonRatingLabel } from '@contracts/audiogonRating';
import type { CrmContactDetail, CrmRecordImage } from '@/services/app-api/crm';
import { buildTimeline, formatDay, itemLabel } from './contactDirectory';
import { formatPhone } from './contactProfile';
import { gearSummary, leadAge, type CrmLead, type LeadGear } from './leads';
import { DetailList } from './pageParts';
import { ReplyPreview } from './SavedRepliesPage';
import { firstNameOf } from './savedReplies';
import { REPLIES_FAILED_NOTE, useSavedReplies } from './useSavedReplies';
import type { LeadContext, LeadPhoto } from './useLeads';
import type { Extra } from './useRecordExtras';

/** The seller's own condition pick: green 8 and up, amber 5 and under. */
export function RatingChip({ item }: { item: LeadGear | undefined }) {
  if (!item?.condition) return <span className="text-xs text-[var(--muted)]">Not given</span>;
  const score = item.rating?.score;
  const tone = score === undefined ? 'neutral' : score >= 8 ? 'success' : score <= 5 ? 'warning' : 'neutral';
  const classes = {
    success: 'border-[var(--chip-success-border)] bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]',
    warning: 'border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] text-[var(--chip-warning-ink)]',
    neutral: 'border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]',
  }[tone];
  return <span className={`inline-block max-w-full truncate rounded-full border px-2 py-0.5 align-middle text-[0.7rem] font-semibold ${classes}`}>{item.rating ? audiogonRatingLabel(item.rating) : item.condition}</span>;
}

export function LeadCard({ title, aside, children, flush = false }: { title: string; aside?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3">
        <h3 data-own-color className="m-0 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">{title}</h3>
        {aside}
      </div>
      <div className={flush ? '' : 'px-5 py-4'}>{children}</div>
    </section>
  );
}

const quiet = (message: string) => <p className="m-0 text-sm text-[var(--muted)]">{message}</p>;
const notGiven = <span className="text-[var(--muted)]">Not given</span>;
const linkClass = 'text-[var(--ink)] underline-offset-2 hover:underline';

export function GearCard({ gear }: { gear: LeadGear[] }) {
  return (
    <LeadCard title={gear.length === 1 ? 'Gear' : `Gear (${gear.length})`} flush>
      <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">
        {gear.map((item) => (
          <li key={item.recordId} className="space-y-3 px-5 py-4">
            <div className="space-y-1.5">
              <p className="m-0 text-[0.95rem] font-semibold leading-snug text-[var(--ink)]">{item.title}</p>
              <RatingChip item={item} />
            </div>
            {item.issues ? <p className="m-0 whitespace-pre-line text-sm leading-relaxed text-[var(--ink)]">{item.issues}</p> : null}
            <div className="pt-3">
            <DetailList rows={[
              ['Packaging', item.originalBox ?? notGiven],
              ['First owner', item.originalOwner ?? notGiven],
              ['Smoke', item.smoke ?? notGiven],
              ...(item.reason ? [['Unqualified', item.reason] as [string, ReactNode]] : []),
            ]} /></div>
          </li>
        ))}
      </ul>
    </LeadCard>
  );
}

export function SellerCard({ lead }: { lead: CrmLead }) {
  return (
    <LeadCard title="Seller">
      <DetailList rows={[
        ['Email', lead.email ? <a href={`mailto:${lead.email}`} className={linkClass}>{lead.email}</a> : notGiven],
        ['Phone', lead.phone ? <a href={`tel:${lead.phone}`} className={linkClass}>{formatPhone(lead.phone)}</a> : notGiven],
        ['Location', [lead.location, lead.zip].filter(Boolean).join(' · ') || notGiven],
        ['Heard via', lead.heard ?? notGiven],
        ['Came from', lead.source ?? notGiven],
        [lead.byHand ? 'Added' : 'Sent', formatDay(lead.submittedAt)],
      ]} />
    </LeadCard>
  );
}

/** Write back from a saved reply. It opens in the person's own email; sending from Signal Path needs a mailbox first. */
export function ReplyCard({ to, name, item, currentUserName, startWith }: {
  to: string | null; name: string | null; item: string; currentUserName?: string; /** The saved reply to open with. */ startWith?: string;
}) {
  const { replies, failed } = useSavedReplies();
  const [replyId, setReplyId] = useState(startWith);
  const choices = (replies ?? []).filter((item) => item.category === 'selling-to-us' || item.category === 'general');
  const reply = choices.find((item) => item.id === replyId) ?? choices[0];
  return (
    <LeadCard
      title="Reply"
      flush
      aside={reply ? (
        <select aria-label="Saved reply" value={reply.id} onChange={(event) => setReplyId(event.target.value)} className="min-w-0 max-w-[15rem] rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--ink)]">
          {choices.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      ) : undefined}
    >
      {failed ? <p className="m-0 px-5 pt-4 text-xs text-[var(--chip-warning-ink)] sm:px-6">{REPLIES_FAILED_NOTE}</p> : null}
      {!reply ? <p className="m-0 px-5 py-4 text-sm text-[var(--muted)] sm:px-6">{replies ? 'No saved replies for selling to us yet.' : 'Loading saved replies…'}</p> : <ReplyPreview key={reply.id} reply={reply} to={to} values={{ first_name: firstNameOf(name), item, my_name: currentUserName ?? '' }} />}
      <p className="m-0 border-t border-[var(--line)] px-5 py-3 text-xs text-[var(--muted)] sm:px-6">Opens in your own email. Log it under Activity so the team can see it.</p>
    </LeadCard>
  );
}

export interface ActivityEvent { id: string; at: string; title: string; detail: string | null }

/** Everything logged with this person, together with the page's own dates (`milestones`). */
export function ActivityCard({ milestones, contact, onLog }: { milestones: ActivityEvent[]; contact: LeadContext['contact']; onLog: () => void }) {
  const events: ActivityEvent[] = [...buildTimeline(contact ?? null, null), ...milestones].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return (
    <LeadCard title="Activity" aside={contact ? <button type="button" onClick={onLog} className="text-xs font-semibold text-[var(--accent)] hover:underline">+ Log activity</button> : null}>
      <ol className="m-0 list-none space-y-5 border-l border-[var(--line)] p-0 pl-6">
        {events.map((event) => (
          <li key={event.id} className="relative">
            <span className="absolute -left-[1.85rem] top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)] ring-4 ring-[var(--panel)]" aria-hidden="true" />
            <p className="m-0 text-sm font-semibold text-[var(--ink)]">{event.title} <span className="ml-1 text-xs font-normal text-[var(--muted)]">{formatDay(event.at)}</span></p>
            {event.detail ? <p className="m-0 mt-0.5 whitespace-pre-line text-sm leading-relaxed text-[var(--muted)]">{event.detail}</p> : null}
          </li>
        ))}
      </ol>
      {contact === null ? <p className="m-0 mt-5 text-xs text-[var(--muted)]">Notes and calls can be logged once this person is a contact.</p> : null}
    </LeadCard>
  );
}

/** The seller's photos, then the ones the team added. Either can fail to load without hiding the other. */
export function PhotosCard({ photos: sent, added, failed, onAdd }: { photos: LeadPhoto[] | undefined; added: Extra<CrmRecordImage>; failed: boolean; onAdd: () => void }) {
  const photos = [...(sent ?? []), ...(added?.rows ?? []).map((image) => ({ url: image.url, title: 'Added by the team' }))];
  const problem = failed ? 'The seller’s photos could not load. Reload the page to try again.' : added === null ? 'Photos the team added could not load.' : !sent ? 'Loading photos…' : null;
  return (
    <LeadCard title={photos.length ? `Photos (${photos.length})` : 'Photos'} aside={<button type="button" onClick={onAdd} className="text-xs font-semibold text-[var(--accent)] hover:underline">+ Add photos</button>}>
      <div className="space-y-3">
        {photos.length ? (
          <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3 xl:grid-cols-2">
            {photos.map((photo, index) => (
              <li key={`${photo.url}-${index}`}>
                <a href={photo.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-[var(--line)] hover:border-[var(--accent)]">
                  <img src={photo.url} alt={`${photo.title}, photo ${index + 1}`} loading="lazy" className="aspect-square w-full object-cover" />
                </a>
              </li>
            ))}
          </ul>
        ) : null}
        {problem ? quiet(problem) : photos.length ? null : quiet('No photos yet.')}
      </div>
    </LeadCard>
  );
}

/** Have we met this person? Other open requests, and gear they have already sold or offered us. */
export function SeenBeforeCard({ gear, others, contact, contactFailed, onOpenLead, onOpenContact }: {
  gear: LeadGear[]; others: CrmLead[]; contact: CrmContactDetail | null | undefined; contactFailed: boolean; onOpenLead: (id: string) => void; onOpenContact: (id: string) => void;
}) {
  const here = new Set([...gear, ...others.flatMap((other) => other.gear)].map((item) => item.recordId));
  const past = (contact?.items ?? []).filter((item) => !item.recordId || !here.has(item.recordId));
  const now = new Date();
  return (
    <LeadCard title="Seen before?" aside={contact ? <button type="button" onClick={() => onOpenContact(contact.contact.id)} className="text-xs font-semibold text-[var(--accent)] hover:underline">Open contact</button> : null}>
      <div className="space-y-4">
        {others.length ? (
          <div>
            <p className="m-0 mb-1.5 text-xs font-semibold text-[var(--chip-warning-ink)]">{others.length === 1 ? 'Another open request' : `${others.length} other open requests`}</p>
            <ul className="m-0 list-none space-y-1 p-0">
              {others.map((other) => (
                <li key={other.id}><button type="button" onClick={() => onOpenLead(other.id)} className="w-full text-left text-sm text-[var(--ink)] hover:text-[var(--accent)]">{gearSummary(other)} <span className="text-xs text-[var(--muted)]">{leadAge(other.submittedAt, now)}</span></button></li>
              ))}
            </ul>
          </div>
        ) : null}
        {past.length ? (
          <div>
            <p className="m-0 mb-1.5 text-xs font-semibold text-[var(--ink)]">Earlier gear ({past.length})</p>
            <ul className="m-0 list-none space-y-1.5 p-0">
              {past.slice(0, 6).map((item, index) => (
                <li key={`${item.recordId ?? 'item'}-${index}`} className="text-sm text-[var(--ink)]">{itemLabel(item.make, item.model) || item.sku || 'Item'}{item.status ? <span className="block text-xs text-[var(--muted)]">{item.status}</span> : null}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {contactFailed ? quiet('Their history could not load.')
          : contact === undefined ? quiet('Checking…')
            : !others.length && !past.length ? quiet('No earlier requests or gear found.') : null}
      </div>
    </LeadCard>
  );
}

import { useId } from 'react';
import { Link } from 'react-router-dom';
import { crmAppApi } from '@/services/app-api';
import { CrmDrawer } from './CrmDrawer';
import { formatDay } from './contactDirectory';
import { CRM_CONTACTS_PATH, formatPhone } from './contactProfile';
import { dealPath } from './deals';
import { CHANNEL_LABELS, senderLabel, STATUS_LABELS, waitingLabel, type CrmInquiry, type InquiryStatus } from './inbox';
import { OwnerSelect } from './OwnerSelect';
import { useSave } from './useSave';

/** One question, with everything the team can do next. */
export function InquiryPanel({ inquiry, now, onClose, onSaved, onOwner, onMakeContact, onMakeDeal, onReply, onDraft }: {
  inquiry: CrmInquiry;
  now: Date;
  onClose: () => void;
  onSaved: (inquiry: CrmInquiry) => void;
  /** Saved, with the panel still open. */
  onOwner: (inquiry: CrmInquiry) => void;
  onMakeContact: () => void;
  onMakeDeal: () => void;
  onReply: () => void;
  /** Draft an answer from the listing. */
  onDraft: () => void;
}) {
  const ownerId = useId();
  const { saving, error, run } = useSave();
  const moves: Array<[InquiryStatus, string]> = inquiry.status === 'open' ? [['answered', 'Mark answered'], ['closed', 'Close']] : [['open', 'Reopen']];
  const rows: Array<[string, string]> = [
    ['From', senderLabel(inquiry)],
    ['Email', inquiry.fromEmail ?? '—'],
    ['Phone', inquiry.fromPhone ? formatPhone(inquiry.fromPhone) : '—'],
    ['Channel', CHANNEL_LABELS[inquiry.channel]],
    ['Item', inquiry.itemLabel ?? '—'],
    ['Received', `${formatDay(inquiry.receivedAt)} · ${waitingLabel(inquiry.receivedAt, now)} ago`],
    ['Status', STATUS_LABELS[inquiry.status]],
  ];
  const buttonClass = 'disabled:cursor-not-allowed disabled:opacity-45 inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
  return (
    <CrmDrawer title={inquiry.subject ?? 'Question'} subtitle={`${CHANNEL_LABELS[inquiry.channel]} · ${senderLabel(inquiry)}`} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
        <section>
          <h4 data-own-color className="m-0 mb-2 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">What they asked</h4>
          <p className="m-0 whitespace-pre-wrap rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-sm leading-relaxed text-[var(--ink)]">{inquiry.message || <span className="text-[var(--muted)]">No message.</span>}</p>
        </section>
        <dl className="m-0 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[var(--muted)]">{label}</dt>
              <dd className="m-0 text-[var(--ink)] [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
          <dt className="self-center text-[var(--muted)]"><label htmlFor={ownerId}>Owner</label></dt>
          <dd className="m-0">
            <OwnerSelect id={ownerId} value={inquiry.owner ?? ''} disabled={saving} onChange={(owner) => void run(async () => onOwner(await crmAppApi.updateCrmInquiry(inquiry.id, { owner: owner || null })))} />
          </dd>
        </dl>
      </div>
      {error ? <p role="alert" className="m-0 px-5 pb-3 text-xs text-[var(--chip-danger-ink)] sm:px-6">{error}</p> : null}
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] px-5 py-4 sm:px-6">
        {inquiry.contactId ? <Link to={`${CRM_CONTACTS_PATH}/${inquiry.contactId}`} className={buttonClass}>Open contact</Link> : <button type="button" onClick={onMakeContact} className={buttonClass}>Make contact</button>}
        {inquiry.dealId ? <Link to={dealPath(inquiry.dealId)} className={buttonClass}>Open deal</Link> : <button type="button" onClick={onMakeDeal} className={`${buttonClass} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)] hover:brightness-110`}>Make deal</button>}
        <button type="button" disabled={!inquiry.message} onClick={onDraft} className={buttonClass}>Draft from listing</button>
        <button type="button" onClick={onReply} className={buttonClass}>Use a saved reply</button>
        {inquiry.fromEmail ? <a href={`mailto:${inquiry.fromEmail}?subject=${encodeURIComponent(`Re: ${inquiry.subject ?? 'your question'}`)}`} className={buttonClass}>Reply by email</a> : null}
        {inquiry.fromPhone ? <a href={`tel:${inquiry.fromPhone}`} className={buttonClass}>Call</a> : null}
        {moves.map(([status, label]) => (
          <button key={status} type="button" disabled={saving} onClick={() => void run(async () => onSaved(await crmAppApi.updateCrmInquiry(inquiry.id, { status })))} className={buttonClass}>{label}</button>
        ))}
      </div>
    </CrmDrawer>
  );
}

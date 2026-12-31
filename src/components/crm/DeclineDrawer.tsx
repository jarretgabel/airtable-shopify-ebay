import { useState } from 'react';
import type { CrmLeadTriage, CrmLeadValue } from '@/services/app-api/crm';
import { CrmDrawer } from './CrmDrawer';
import { declineReason, splitDeclines, suggestedDecline } from './declineLead';
import { fieldClass } from './formParts';
import { gearSummary, leadName, type CrmLead } from './leads';
import { ReplyPreview } from './SavedRepliesPage';
import { firstNameOf } from './savedReplies';
import { useCrmLists } from './useCrmLists';
import { useSave } from './useSave';
import { REPLIES_FAILED_NOTE, useSavedReplies } from './useSavedReplies';

const labelClass = 'mb-1.5 block text-xs font-semibold text-[var(--ink)]';

/** A decline ready to check and send from the person's own email. The app sends nothing; marking it declined is a separate click. */
export function DeclineDrawer({ lead, triage, value, currentUserName, onDeclined, onClose }: {
  lead: CrmLead; triage?: CrmLeadTriage; value?: CrmLeadValue; currentUserName?: string; onDeclined: (reason: string) => Promise<void>; onClose: () => void;
}) {
  const { replies, failed } = useSavedReplies();
  const reasons = useCrmLists()['lead-reason'];
  const { saving, error, run } = useSave();
  const [pickedReply, setPickedReply] = useState<string | null>(null);
  const [pickedReason, setPickedReason] = useState<string | null>(null);
  const { declines, others } = splitDeclines(replies ?? []);
  const reply = [...declines, ...others].find((item) => item.id === (pickedReply ?? suggestedDecline(triage)));
  const reason = pickedReason ?? declineReason(reply?.id, triage, value, reasons);
  const close = () => { if (!saving) onClose(); };

  const intro = (
    <>
      <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-sm leading-relaxed text-[var(--ink)]">
        <p className="m-0 font-semibold">{lead.gear.length > 1 ? `All ${lead.gear.length} items they offered` : 'What they offered'}</p>
        <ul className="m-0 mt-1 list-disc pl-4 [overflow-wrap:anywhere]">
          {lead.gear.length ? lead.gear.map((item) => <li key={item.recordId}>{item.title}</li>) : <li>{gearSummary(lead)}</li>}
        </ul>
        {triage?.likelyJunk && triage.explanation ? <p className="m-0 mt-2 text-xs text-[var(--muted)]">AI check: {triage.explanation}</p> : null}
      </div>
      {failed ? <p className="m-0 text-xs text-[var(--chip-warning-ink)]">{REPLIES_FAILED_NOTE}</p> : null}
      {lead.email ? null : <p className="m-0 text-xs text-[var(--chip-warning-ink)]">They gave no email address.</p>}
      <label className="block">
        <span className={labelClass}>Reply</span>
        <select value={reply?.id ?? ''} disabled={!replies} onChange={(event) => setPickedReply(event.target.value)} className={`${fieldClass} border-[var(--line)]`}>
          {reply ? null : <option value="">{replies ? 'Pick a reply' : 'Loading saved replies…'}</option>}
          {declines.length ? <optgroup label="Declines">{declines.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</optgroup> : null}
          {others.length ? <optgroup label="Other replies">{others.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</optgroup> : null}
        </select>
      </label>
    </>
  );

  const finish = (
    <form className="col-span-2 mt-2 border-t border-[var(--line)] pt-4" aria-label="Mark declined" onSubmit={(event) => { event.preventDefault(); if (reason) void run(() => onDeclined(reason)); }}>
      <label className="block">
        <span className={labelClass}>Once it’s sent, why was it declined?</span>
        <select value={reason} disabled={saving} onChange={(event) => setPickedReason(event.target.value)} className={`${fieldClass} border-[var(--line)]`}>
          <option value="">Pick a reason</option>
          {reasons.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      </label>
      {error ? <p role="alert" className="m-0 mt-2 text-xs text-[var(--chip-danger-ink)]">{error}</p> : null}
      <button type="submit" disabled={!reason || saving} className="mt-3 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45">{saving ? 'Saving…' : 'Mark declined'}</button>
      <p className="m-0 mt-2 text-xs text-[var(--muted)]">It moves to Unqualified leads.{lead.gear.length ? ' The gear stays in Quote Requests until you reject it there.' : ''}</p>
    </form>
  );

  return (
    <CrmDrawer title="Prepare a decline" subtitle={`To ${leadName(lead)}`} onClose={close}>
      {reply ? (
        <ReplyPreview key={reply.id} reply={reply} to={lead.email} values={{ first_name: firstNameOf(lead.sellerName), item: gearSummary(lead), my_name: currentUserName ?? '' }} intro={intro} extraAction={finish} />
      ) : (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-5 sm:px-6">{intro}</div>
          <div className="grid grid-cols-2 px-5 pb-4 sm:px-6">{finish}</div>
        </>
      )}
    </CrmDrawer>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { crmAppApi } from '@/services/app-api';
import type { CrmAnswerDraft, CrmListing, ListingSource } from '@/services/app-api/crm';
import { COVERAGE_NOTES, replyFromDraft, searchListings, SOURCE_LABELS, suggestListings } from './answerDraft';
import { CrmDrawer } from './CrmDrawer';
import { fieldClass } from './formParts';
import { senderLabel, type CrmInquiry } from './inbox';
import { ReplyPreview } from './SavedRepliesPage';
import { firstNameOf } from './savedReplies';

const MAX_SHOWN = 30;
const buttonClass = 'inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]';

type Step =
  | { name: 'pick' }
  | { name: 'writing'; listing: CrmListing }
  | { name: 'failed'; listing: CrmListing }
  | { name: 'done'; listing: CrmListing; draft: CrmAnswerDraft };

/** Pick the listing a question is about, then edit the answer drafted from it. A person copies or emails it; the app sends nothing. */
export function DraftReplyDrawer({ inquiry, currentUserName, onClose }: { inquiry: CrmInquiry; currentUserName?: string; onClose: () => void }) {
  const [state, setState] = useState<{ listings: CrmListing[]; failed: ListingSource[] } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState<Step>({ name: 'pick' });

  useEffect(() => {
    let cancelled = false;
    setLoadFailed(false);
    crmAppApi.listCrmListings()
      .then((result) => { if (!cancelled) setState(result); })
      .catch(() => { if (!cancelled) setLoadFailed(true); });
    return () => { cancelled = true; };
  }, [attempt]);

  const write = useCallback((listing: CrmListing) => {
    setStep({ name: 'writing', listing });
    // A slow answer for a listing the person has moved on from is dropped.
    const settle = (next: Step) => setStep((current) => (current.name === 'writing' && current.listing === listing ? next : current));
    crmAppApi.draftCrmAnswer(inquiry.id, listing)
      .then((draft) => settle({ name: 'done', listing, draft }))
      .catch(() => settle({ name: 'failed', listing }));
  }, [inquiry.id]);

  const pickAgain = <button type="button" onClick={() => setStep({ name: 'pick' })} className={buttonClass}>Pick another listing</button>;

  return (
    <CrmDrawer title="Draft a reply" subtitle={`To ${senderLabel(inquiry)}`} onClose={onClose}>
      {step.name === 'done' ? (
        <ReplyPreview
          reply={replyFromDraft(step.draft, inquiry.channel)}
          values={{ first_name: firstNameOf(inquiry.contactName ?? inquiry.fromName), my_name: currentUserName ?? '' }}
          to={inquiry.fromEmail}
          emailable={inquiry.channel !== 'ebay'}
          intro={<DraftBasis listing={step.listing} draft={step.draft} question={inquiry.message} />}
          extraAction={pickAgain}
        />
      ) : step.name === 'pick' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5 sm:px-6">
          {loadFailed ? (
            <div role="alert" className="text-sm text-[var(--muted)]">
              <p className="m-0 mb-3">The listings could not load. Try again in a moment.</p>
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className={buttonClass}>Try again</button>
            </div>
          ) : state === null ? <p role="status" className="m-0 text-sm text-[var(--muted)]">Loading listings…</p> : <ListingPicker {...state} inquiry={inquiry} onPick={write} />}
        </div>
      ) : (
        <div className="flex flex-col items-start gap-4 px-5 py-5 text-sm sm:px-6">
          <p className="m-0 font-semibold text-[var(--ink)]">{step.listing.title}</p>
          {step.name === 'writing' ? <p role="status" className="m-0 text-[var(--muted)]">Reading the listing and writing a draft…</p> : (
            <>
              <p role="alert" className="m-0 text-[var(--chip-danger-ink)]">The draft could not be written. The listing may have just ended, or the AI service may be busy.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => write(step.listing)} className={buttonClass}>Try again</button>
                {pickAgain}
              </div>
            </>
          )}
        </div>
      )}
    </CrmDrawer>
  );
}

function ListingPicker({ listings, failed, inquiry, onPick }: { listings: CrmListing[]; failed: ListingSource[]; inquiry: CrmInquiry; onPick: (listing: CrmListing) => void }) {
  const [search, setSearch] = useState('');
  const suggested = useMemo(() => suggestListings(listings, inquiry), [listings, inquiry]);
  const found = useMemo(() => searchListings(listings, search), [listings, search]);
  const searching = Boolean(search.trim());
  const row = (listing: CrmListing) => (
    <li key={`${listing.source}-${listing.id}`}>
      <button type="button" onClick={() => onPick(listing)} className="flex w-full items-start justify-between gap-3 rounded-lg border border-[var(--line)] px-3 py-2 text-left text-sm text-[var(--ink)] hover:border-[var(--accent)]">
        <span className="min-w-0 [overflow-wrap:anywhere]">{listing.title}</span>
        <span className="shrink-0 text-xs text-[var(--muted)]">{SOURCE_LABELS[listing.source]}</span>
      </button>
    </li>
  );
  const heading = 'm-0 mb-2 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]';
  return (
    <>
      {failed.length ? <p role="alert" className="m-0 rounded-xl border border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] px-3 py-2 text-xs text-[var(--chip-warning-ink)]">{failed.map((source) => SOURCE_LABELS[source]).join(' and ')} listings could not load, so they are missing here.</p> : null}
      <p className="m-0 whitespace-pre-wrap rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-sm leading-relaxed text-[var(--ink)]">{inquiry.message}</p>
      <input type="search" aria-label="Search listings" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Which listing is it about?" className={`${fieldClass} border-[var(--line)]`} />
      {suggested.length && !searching ? (
        <section>
          <h4 data-own-color className={heading}>Looks like</h4>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{suggested.map(row)}</ul>
        </section>
      ) : null}
      <section>
        <h4 data-own-color className={heading}>{searching ? 'Matches' : 'Active listings'}</h4>
        {found.length ? <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{found.slice(0, MAX_SHOWN).map(row)}</ul> : <p className="m-0 text-sm text-[var(--muted)]">No active listings match.</p>}
        {found.length > MAX_SHOWN ? <p className="m-0 mt-2 text-xs text-[var(--muted)]">Showing {MAX_SHOWN} of {found.length}. Search to narrow it down.</p> : null}
      </section>
    </>
  );
}

function DraftBasis({ listing, draft, question }: { listing: CrmListing; draft: CrmAnswerDraft; question: string | null }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-xs leading-relaxed text-[var(--ink)]">
      <p className="m-0"><span className="font-semibold">They asked:</span> {question}</p>
      <p className="m-0 mt-2"><span className="font-semibold">Written by AI from the {SOURCE_LABELS[listing.source]} listing:</span> {draft.listingTitle}. {COVERAGE_NOTES[draft.coverage]} Check it before you send it.</p>
      {draft.available ? null : <p className="m-0 mt-2 font-semibold text-[var(--chip-warning-ink)]">This listing shows as not available.</p>}
      {draft.evidence.length ? (
        <>
          <p className="m-0 mt-2 font-semibold">What the listing says</p>
          <ul className="m-0 mt-1 list-disc pl-4 text-[var(--muted)]">{draft.evidence.map((line) => <li key={line}>{line}</li>)}</ul>
        </>
      ) : null}
    </div>
  );
}

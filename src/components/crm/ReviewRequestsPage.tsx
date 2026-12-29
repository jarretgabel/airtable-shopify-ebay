import { useCallback, useEffect, useMemo, useState } from 'react';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { BuyerRow, CrmReviewRequest } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { CrmDrawer } from './CrmDrawer';
import { formatDay } from './contactDirectory';
import { NotReadyNote, PanelHeading } from './pageParts';
import { REVIEW_WINDOW, reviewCandidates, reviewDraft, splitAsked, type ReviewCandidate } from './reviewRequests';
import { ReplyPreview } from './SavedRepliesPage';
import { useSave } from './useSave';

const askedButton = 'shrink-0 rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45';

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Signal Path CRM: recent buyers to ask for a Google review. A person opens each draft in their own email. */
export function ReviewRequestsPage({ currentUserRole, currentUserName }: { currentUserRole: UserRole; currentUserName?: string }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const [buyers, setBuyers] = useState<BuyerRow[] | null>(null);
  const [requests, setRequests] = useState<{ ready: boolean; rows: CrmReviewRequest[] }>({ ready: true, rows: [] });
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<ReviewCandidate | null>(null);
  const now = useMemo(() => new Date(), []);

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    setError(null);
    setBuyers(null);
    const from = isoDay(new Date(now.getTime() - (REVIEW_WINDOW.maxDays + 1) * 86_400_000));
    // Without who was already asked, the list could ask someone twice, so both have to load.
    Promise.all([crmAppApi.getBuyers({ from }), crmAppApi.listCrmReviewRequests()])
      .then(([result, asked]) => { if (!cancelled) { setBuyers(result.buyers); setRequests(asked); } })
      .catch(() => { if (!cancelled) setError('Recent buyers could not load. The database may be busy; try again in a moment.'); });
    return () => { cancelled = true; };
  }, [attempt, fullAccess, now]);

  const candidates = useMemo(() => reviewCandidates(buyers ?? [], now), [buyers, now]);
  const { toAsk, asked } = useMemo(() => splitAsked(candidates, requests.rows), [candidates, requests]);
  const close = useCallback(() => setOpen(null), []);
  const { saving, error: saveError, run } = useSave();
  const mark = (candidate: ReviewCandidate, value: boolean) => void run(async () => {
    const rows = await crmAppApi.saveCrmReviewRequest({ email: candidate.email, personName: candidate.name, item: candidate.item, asked: value });
    setRequests({ ready: true, rows });
    setOpen(null);
  });

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Review requests" />
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Customer data is limited to admin, owner and developer accounts.</p>
      </AppPageLayout>
    );
  }

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="CRM" title="Review requests" detail={buyers ? `${toAsk.length} ready to ask` : undefined} />

      <p className="m-0 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-sm text-[var(--muted)]">
        Buyers from the last {REVIEW_WINDOW.minDays} to {REVIEW_WINDOW.maxDays} days. Each one opens a draft in your own email; nothing sends from the app. eBay buyers are left out, because eBay doesn't allow asking them off eBay.
      </p>

      {requests.ready ? null : <NotReadyNote>Marking who was asked is off until the database has a table for it.</NotReadyNote>}
      {saveError && !open ? <p role="alert" className="m-0 text-sm text-[var(--chip-danger-ink)]">{saveError}</p> : null}

      {error ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">
          <p className="m-0">{error}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-4 rounded-lg border border-[var(--line)] px-4 py-2 font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Try again</button>
        </div>
      ) : buyers === null ? (
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Loading recent buyers…</p>
      ) : toAsk.length === 0 ? (
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">No one to ask right now. Buyers show up here {REVIEW_WINDOW.minDays} days after a purchase.</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-0">
          {toAsk.map((candidate) => (
            <li key={candidate.key} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-[var(--ink)]">{candidate.name ?? candidate.email}</span>
                <span className="block truncate text-xs text-[var(--muted)]">{[candidate.item, candidate.soldVia].filter(Boolean).join(' · ') || 'Item not named'}</span>
              </span>
              <span className="shrink-0 text-xs text-[var(--muted)]">Bought {formatDay(candidate.boughtAt)} · {candidate.daysAgo} days ago</span>
              <button type="button" onClick={() => setOpen(candidate)} className="shrink-0 rounded-lg border border-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-bg)]">Draft request</button>
              <button type="button" disabled={!requests.ready || saving} aria-label={`Mark ${candidate.name ?? candidate.email} as asked`} onClick={() => mark(candidate, true)} className={askedButton}>Mark as asked</button>
            </li>
          ))}
        </ul>
      )}

      {buyers && asked.length ? (
        <section>
          <PanelHeading>Already asked</PanelHeading>
          <ul className="m-0 list-none divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-0">
            {asked.map((candidate) => (
              <li key={candidate.key} className="flex items-center gap-4 px-4 py-2.5 text-sm">
                <span className="min-w-0 flex-1 truncate text-[var(--ink)]">{candidate.name ?? candidate.email}</span>
                <span className="shrink-0 text-xs text-[var(--muted)]">Asked {formatDay(candidate.askedAt)}</span>
                <button type="button" disabled={saving} aria-label={`Undo: ${candidate.name ?? candidate.email} was not asked`} onClick={() => mark(candidate, false)} className={askedButton}>Undo</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="m-0 text-xs text-[var(--muted)]">Still to set up: RAV's Google review link (it goes where the draft says [Google review link]). Mark each person as asked once you send the email; they are not listed again. Checks up to the 50 most recent buyers the app loads at once.</p>

      {open ? (
        <CrmDrawer title="Ask for a review" subtitle={open.name ?? open.email} onClose={close}>
          <ReplyPreview
            key={open.key}
            reply={{ id: `review-${open.key}`, title: 'Review request', category: 'general', ...reviewDraft(open, currentUserName ?? '') }}
            values={{}}
            to={open.email}
            extraAction={(
              <>
                <button type="button" disabled={!requests.ready || saving} onClick={() => mark(open, true)} className={`${askedButton} col-span-2 py-2.5`}>{saving ? 'Saving…' : 'Mark as asked'}</button>
                {saveError ? <p role="alert" className="col-span-2 m-0 text-xs text-[var(--chip-danger-ink)]">{saveError}</p> : null}
              </>
            )}
          />
        </CrmDrawer>
      ) : null}
    </AppPageLayout>
  );
}

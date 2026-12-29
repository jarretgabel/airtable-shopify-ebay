import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { crmAppApi } from '@/services/app-api';
import { useAuthStore } from '@/stores/auth/authStore';
import type { UserRole } from '@/stores/auth/authTypes';
import { AddPhotosDrawer } from './AddPhotosDrawer';
import { CloseDealDrawer } from './CloseDealForm';
import { ConversationColumn } from './ConversationColumn';
import { formatDay } from './contactDirectory';
import { formatPhone } from './contactProfile';
import { DealFormDrawer } from './DealForm';
import { StageSteps } from './dealParts';
import { CRM_DEALS_PATH, isDealDue } from './deals';
import { threadPath } from './email';
import { ActivityCard, GearCard, LeadCard, PhotosCard, ReplyCard, SeenBeforeCard, type ActivityEvent } from './leadParts';
import { LogActivityDrawer } from './LogActivityForm';
import { personName } from './noteDraft';
import { DetailList, LoadError, PanelMessage } from './pageParts';
import {
  CLOSED_STAGES, dealChanges, daysInStage, draftFromDeal, FOLLOW_UP_STAGES, formatCents, movesFrom, STAGE_LABELS, stageAgeLabel, type CrmDeal, type DealStage,
} from './pipeline';
import { FollowUpDrawer, FollowUpsCard } from './RecordFollowUps';
import { TeamNoteDrawer } from './TeamNotes';
import { useDealContext, useDeals } from './useDeals';
import { useEmail } from './useEmail';
import { refreshDueFollowUps } from './useDueFollowUps';
import { useRecordExtras } from './useRecordExtras';
import { useSave } from './useSave';
import { buildThreadLookup } from './waiting';

const buttonClass = 'inline-flex items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
const primaryClass = `${buttonClass} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)] hover:brightness-110`;

/** The saved reply that fits the stage; anything else starts with the first one. */
function replyFor(stage: DealStage): string | undefined {
  if (stage === 'potential') return 'offer';
  if (stage === 'quote-sent' || FOLLOW_UP_STAGES.includes(stage)) return 'offer-follow-up';
  return stage === 'accepted' || stage === 'scheduled' ? 'pickup' : undefined;
}

function milestones(deal: CrmDeal): ActivityEvent[] {
  const opened: ActivityEvent = { id: 'opened', at: deal.createdAt, title: 'Deal opened', detail: null };
  return deal.stageChangedAt && deal.stageChangedAt !== deal.createdAt ? [{ id: 'stage', at: deal.stageChangedAt, title: `Moved to ${STAGE_LABELS[deal.stage]}`, detail: deal.closeReason }, opened] : [opened];
}

/** Signal Path CRM: one deal. The deal and its gear on the left, the conversation in the middle, photos and history on the right. */
export function DealPage({ currentUserRole, currentUserName, dealId }: { currentUserRole: UserRole; currentUserName?: string; dealId: string }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const now = useMemo(() => new Date(), []);
  const [attempt, setAttempt] = useState(0);
  const [contextAttempt, setContextAttempt] = useState(0);
  const [drawer, setDrawer] = useState<'log' | 'note' | 'photos' | 'follow-up' | 'edit' | 'close' | null>(null);
  const users = useAuthStore((state) => state.users);
  const stageSave = useSave();
  const { data, failed, showSaved } = useDeals(fullAccess, attempt);
  const deal = useMemo(() => data?.deals.find((item) => item.id === dealId) ?? null, [data, dealId]);
  const { contact, contactFailed, gear, photos, gearFailed } = useDealContext(deal, contextAttempt);
  const { notes, images, followUps, showSaved: showExtras } = useRecordExtras('deal', deal?.id ?? null);
  const mail = useEmail(fullAccess, attempt);
  const contactId = deal?.contactId ?? contact?.contact.id ?? null;
  const contactEmail = deal?.contactEmail ?? contact?.contact.email ?? null;
  const threads = useMemo(
    () => (mail.data?.ready ? buildThreadLookup(mail.data.threads)({ dealId, contactId, email: contactEmail }) : []),
    [mail.data, dealId, contactId, contactEmail],
  );
  const closeDrawer = useCallback(() => setDrawer(null), []);

  const backButton = (
    <button type="button" onClick={() => navigate(CRM_DEALS_PATH)} className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--ink)]">
      <span aria-hidden="true">←</span> Deals
    </button>
  );

  if (!fullAccess) return <AppPageLayout>{backButton}<PanelMessage>Deals are limited to admin, owner and developer accounts.</PanelMessage></AppPageLayout>;
  if (failed) return <AppPageLayout>{backButton}<LoadError message="This deal could not load. The database may be busy; try again in a moment." onRetry={() => setAttempt((value) => value + 1)} /></AppPageLayout>;
  if (!data) return <AppPageLayout>{backButton}<PanelMessage>Loading deal…</PanelMessage></AppPageLayout>;
  if (!deal) return <AppPageLayout>{backButton}<PanelMessage>{data.ready ? 'This deal was not found.' : 'Not set up yet: deals need a table in the database.'}</PanelMessage></AppPageLayout>;

  const draft = draftFromDeal(deal);
  /** Saves on the deal, shows the result and closes the form. */
  const saveDeal = async (changes: Parameters<typeof crmAppApi.updateCrmDeal>[1]) => {
    showSaved(await crmAppApi.updateCrmDeal(deal.id, changes));
    setDrawer(null);
  };
  const moveTo = (stage: DealStage) => void stageSave.run(() => saveDeal({ stage }));
  const due = isDealDue(deal, now, data.days);
  const closed = CLOSED_STAGES.has(deal.stage);
  const [nextMove, ...otherMoves] = movesFrom(deal);
  const name = deal.contactName ?? contact?.contact.name ?? null;
  const phone = contact?.contact.phone ?? deal.contactPhone ?? null;
  const missing = <span className="text-[var(--muted)]">Not set</span>;

  return (
    <AppPageLayout className="!gap-5">
      {backButton}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="m-0 text-[0.7rem] font-bold uppercase tracking-[0.18em] text-[var(--accent)]">{STAGE_LABELS[deal.stage]} · {stageAgeLabel(daysInStage(deal, now))}{due ? ' · Follow-up due' : ''}</p>
          <h2 className="font-display m-0 mt-1 text-[1.8rem] font-normal leading-[1.05] text-[var(--heading-ink)] [overflow-wrap:anywhere] sm:text-[2.3rem]">{deal.title}</h2>
          <p className="m-0 mt-1.5 text-sm text-[var(--muted)]">{[name ?? contactEmail ?? 'No contact', deal.valueCents === null ? null : formatCents(deal.valueCents)].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <button type="button" onClick={() => setDrawer('edit')} className={buttonClass}>Edit</button>
          {closed ? null : <button type="button" onClick={() => setDrawer('close')} className={buttonClass}>Close deal</button>}
          {otherMoves.map((stage) => <button key={stage} type="button" disabled={stageSave.saving} onClick={() => moveTo(stage)} className={`${buttonClass} disabled:cursor-wait disabled:opacity-60`}>{`Mark ${STAGE_LABELS[stage].toLowerCase()}`}</button>)}
          {nextMove ? <button type="button" disabled={stageSave.saving} onClick={() => moveTo(nextMove)} className={`${primaryClass} disabled:cursor-wait disabled:opacity-60 ${otherMoves.length ? '' : 'col-span-2'}`}>{`Move to ${STAGE_LABELS[nextMove]}`}</button> : null}
        </div>
      </header>
      {stageSave.error ? <p role="alert" className="m-0 text-sm text-[var(--chip-danger-ink)]">{stageSave.error}</p> : null}

      <StageSteps deal={deal} />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)_17rem]">
        <div className="min-w-0 space-y-5">
          <LeadCard title="Deal">
            <DetailList rows={[
              ['Value', deal.valueCents === null ? missing : formatCents(deal.valueCents)],
              ['Owner', deal.owner ? personName(users, deal.owner) : missing],
              ['Next step', deal.nextStep ?? missing],
              ['Expected', deal.expectedOn ? formatDay(deal.expectedOn) : missing],
              ['In stage since', formatDay(deal.stageChangedAt ?? deal.createdAt)],
              ...(deal.closeReason ? [['Reason', deal.closeReason] as [string, string]] : []),
              ['Came from', deal.source ?? missing],
              ['Email', contactEmail ? <a href={`mailto:${contactEmail}`} className="text-[var(--ink)] underline-offset-2 hover:underline">{contactEmail}</a> : missing],
              ['Phone', phone ? <a href={`tel:${phone}`} className="text-[var(--ink)] underline-offset-2 hover:underline">{formatPhone(phone)}</a> : missing],
            ]} />
            {deal.notes ? <p className="m-0 mt-4 whitespace-pre-line border-t border-[var(--line)] pt-4 text-sm leading-relaxed text-[var(--ink)]">{deal.notes}</p> : null}
          </LeadCard>
          <FollowUpsCard followUps={followUps} onAdd={() => setDrawer('follow-up')} onDone={(id) => showExtras({ followUps: followUps && { ...followUps, rows: followUps.rows.filter((row) => row.id !== id) } })} />
          {gear?.length ? <GearCard gear={gear} /> : null}
        </div>
        <ConversationColumn
          threads={threads}
          emailState={mail.failed ? 'failed' : !mail.data ? undefined : mail.data.ready ? 'ready' : 'off'}
          notes={notes}
          onOpenEmail={(id) => navigate(threadPath(id))}
          onAddNote={() => setDrawer('note')}
          reply={<ReplyCard key={deal.id} to={contactEmail} name={name} item={deal.title} currentUserName={currentUserName} startWith={replyFor(deal.stage)} />}
          activity={<ActivityCard milestones={milestones(deal)} contact={contact} onLog={() => setDrawer('log')} />}
        />
        <div className="min-w-0 space-y-5 lg:col-start-2 xl:col-start-auto">
          <PhotosCard photos={photos} added={images} failed={gearFailed} onAdd={() => setDrawer('photos')} />
          <SeenBeforeCard gear={gear ?? []} others={[]} contact={contact} contactFailed={contactFailed} onOpenLead={() => undefined} onOpenContact={(id) => navigate(`/crm/contacts/${encodeURIComponent(id)}`)} />
        </div>
      </div>

      {drawer === 'edit' ? <DealFormDrawer title="Edit deal" subtitle={deal.title} initial={draft} onSave={async (next) => { const changes = dealChanges(draft, next); if (changes) await saveDeal(changes); else setDrawer(null); }} onClose={closeDrawer} /> : null}
      {drawer === 'close' ? <CloseDealDrawer name={deal.title} track={deal.track} onSave={saveDeal} onClose={closeDrawer} /> : null}
      {drawer === 'note' ? <TeamNoteDrawer name={deal.title} onSave={async (note) => { showExtras({ notes: { ready: true, rows: await crmAppApi.addCrmRecordNote('deal', deal.id, note) } }); setDrawer(null); }} onClose={closeDrawer} /> : null}
      {drawer === 'follow-up' ? <FollowUpDrawer name={deal.title} owner={deal.owner} onSave={async (followUp) => { showExtras({ followUps: { ready: true, rows: await crmAppApi.addCrmRecordFollowUp('deal', deal.id, followUp) } }); refreshDueFollowUps(); setDrawer(null); }} onClose={closeDrawer} /> : null}
      {drawer === 'photos' ? <AddPhotosDrawer name={deal.title} onSave={async (file) => showExtras({ images: { ready: true, rows: await crmAppApi.addCrmRecordPhoto('deal', deal.id, file) } })} onClose={closeDrawer} /> : null}
      {drawer === 'log' ? <LogActivityDrawer name={name ?? contactEmail ?? deal.title} contactId={contact?.contact.id ?? null} onClose={closeDrawer} onSaved={() => { setDrawer(null); setContextAttempt((value) => value + 1); }} /> : null}
    </AppPageLayout>
  );
}

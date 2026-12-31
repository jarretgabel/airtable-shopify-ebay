import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { buildQuoteRequestPath } from '@/services/usedGearOperationalRouting';
import { crmAppApi } from '@/services/app-api';
import type { CrmLeadState, LeadStatus } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { AddPhotosDrawer } from './AddPhotosDrawer';
import { ConversationColumn } from './ConversationColumn';
import { threadPath } from './email';
import { ActivityCard, GearCard, LeadCard, PhotosCard, ReplyCard, SeenBeforeCard, SellerCard } from './leadParts';
import { CRM_LEADS_PATH, gearSummary, leadAge, leadName, leadPath, sameSeller, unqualifiedReason } from './leads';
import { DeclineDrawer } from './DeclineDrawer';
import { DealFormDrawer } from './DealForm';
import { LEAD_STATUS_LABELS, leadStatus } from './leadStatus';
import { LeadFormDrawer } from './LeadForm';
import { LeadStatusPicker, UnqualifiedDrawer } from './LeadStatusForm';
import { LogActivityDrawer } from './LogActivityForm';
import { LoadError, PanelMessage } from './pageParts';
import { dealPath } from './deals';
import { draftFromLead, newDealInput } from './pipeline';
import { FollowUpDrawer, FollowUpsCard } from './RecordFollowUps';
import { TeamNoteDrawer } from './TeamNotes';
import { useLeadContext, useLeads } from './useLeads';
import { refreshDueFollowUps } from './useDueFollowUps';
import { useRecordExtras } from './useRecordExtras';
import { useSave } from './useSave';
import { buildThreadLookup } from './waiting';

const buttonClass = 'inline-flex items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
const primaryClass = `${buttonClass} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)] hover:brightness-110`;

/** Signal Path CRM: one lead. The gear and seller on the left, the conversation in the middle, photos and history on the right. */
export function LeadPage({ currentUserRole, currentUserName, leadId }: { currentUserRole: UserRole; currentUserName?: string; leadId: string }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [contextAttempt, setContextAttempt] = useState(0);
  const [drawer, setDrawer] = useState<'log' | 'deal' | 'unqualified' | 'decline' | 'edit' | 'note' | 'photos' | 'follow-up' | null>(null);
  const { data, failed, showSaved } = useLeads(fullAccess, attempt);
  // An open lead wins when part of the same submission was already rejected.
  const lead = useMemo(() => data?.leads.find((item) => item.id === leadId) ?? null, [data, leadId]);
  const others = useMemo(() => (lead && data ? sameSeller(lead, data.leads) : []), [lead, data]);
  const context = useLeadContext(lead, contextAttempt);
  const { notes, images, followUps, showSaved: showExtras } = useRecordExtras('lead', lead?.id ?? null);
  const statusSave = useSave();
  const contactId = context.contact?.contact.id ?? null;
  const threads = useMemo(() => (lead && data ? buildThreadLookup(data.threads)({ leadId: lead.id, contactId, email: lead.email }) : []), [lead, data, contactId]);
  const closeDrawer = useCallback(() => setDrawer(null), []);

  const backButton = (
    <button type="button" onClick={() => navigate(CRM_LEADS_PATH)} className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--ink)]">
      <span aria-hidden="true">←</span> Leads
    </button>
  );

  if (!fullAccess) return <AppPageLayout>{backButton}<PanelMessage>Leads are limited to admin, owner and developer accounts.</PanelMessage></AppPageLayout>;
  if (failed) return <AppPageLayout>{backButton}<LoadError message="This lead could not load. The database may be busy; try again in a moment." onRetry={() => setAttempt((value) => value + 1)} /></AppPageLayout>;
  if (!data) return <AppPageLayout>{backButton}<PanelMessage>Loading lead…</PanelMessage></AppPageLayout>;
  if (!lead) return <AppPageLayout>{backButton}<PanelMessage>This lead is no longer open. It may have been accepted, which moves the gear to the Parking Lot.</PanelMessage></AppPageLayout>;

  const status = leadStatus(lead, data.states);
  /** Saves on the lead and shows the result. */
  const saveLead = async (changes: Parameters<typeof crmAppApi.updateCrmLead>[1]) => {
    const saved: CrmLeadState = await crmAppApi.updateCrmLead(lead.id, changes);
    showSaved(saved);
  };
  const pickStatus = (next: LeadStatus) => { if (next === 'unqualified') setDrawer('unqualified'); else void statusSave.run(() => saveLead({ status: next })); };
  /** A lead added by hand has no quote request to accept or reject. */
  const request = lead.gear[0];
  const { dealId } = lead;
  const canDecline = lead.open && !dealId && Boolean(data.states);
  /** Two buttons to a row on a phone: the last one fills its row when it would sit there alone. */
  const earlier = [lead.phone, lead.byHand, canDecline].filter(Boolean).length;
  const fill = (earlier + (request ? 1 : 0)) % 2 === 0 ? 'col-span-2' : '';

  return (
    <AppPageLayout className="!gap-5">
      {backButton}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="m-0 text-[0.7rem] font-bold uppercase tracking-[0.18em] text-[var(--accent)]">{status === 'converted' ? LEAD_STATUS_LABELS[status] : `${LEAD_STATUS_LABELS[status]} lead`} · {leadAge(lead.submittedAt, new Date())}</p>
          <h2 className="font-display m-0 mt-1 text-[1.8rem] font-normal leading-[1.05] text-[var(--heading-ink)] [overflow-wrap:anywhere] sm:text-[2.3rem]">{leadName(lead)}</h2>
          <p className="m-0 mt-1.5 text-sm text-[var(--muted)]">{gearSummary(lead)}</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          {lead.phone ? <a href={`tel:${lead.phone}`} className={buttonClass}>Call</a> : null}
          {lead.byHand ? <button type="button" onClick={() => setDrawer('edit')} className={buttonClass}>Edit lead</button> : null}
          {canDecline ? <button type="button" onClick={() => setDrawer('decline')} className={buttonClass}>Prepare decline</button> : null}
          <button type="button" onClick={() => (dealId ? navigate(dealPath(dealId)) : setDrawer('deal'))} className={request ? buttonClass : `${primaryClass} ${fill}`}>{dealId ? 'Open deal' : 'Make a deal'}</button>
          {/* Accepting and rejecting stay on the intake form, so there is one place that changes an item's status. */}
          {request ? (
            <button type="button" onClick={() => navigate(buildQuoteRequestPath(request.recordId))} className={`${primaryClass} ${fill}`}>
              {lead.rejected ? 'Open request' : 'Accept or reject'}
            </button>
          ) : null}
        </div>
      </header>
      {lead.rejected ? <p className="m-0 text-sm text-[var(--muted)]">Rejected in Quote Requests{unqualifiedReason(lead) ? `: ${unqualifiedReason(lead)}` : ''}. Open the request to bring it back.</p>
        : dealId ? <p className="m-0 text-sm text-[var(--muted)]">This lead is now a deal. Follow it up from the deal page.</p>
        : data.states ? <LeadStatusPicker status={status} saving={statusSave.saving} error={statusSave.error} onPick={pickStatus} />
          : <p role="status" className="m-0 text-sm text-[var(--chip-warning-ink)]">The saved status could not load. Reload the page to change it.</p>}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)_17rem]">
        <div className="min-w-0 space-y-5">
          {request ? <GearCard gear={lead.gear} /> : <LeadCard title="Gear"><p className="m-0 text-[0.95rem] font-semibold leading-snug text-[var(--ink)]">{gearSummary(lead)}</p></LeadCard>}
          <SellerCard lead={lead} />
          <FollowUpsCard followUps={followUps} onAdd={() => setDrawer('follow-up')} onDone={(id) => showExtras({ followUps: followUps && { ...followUps, rows: followUps.rows.filter((row) => row.id !== id) } })} />
        </div>
        <ConversationColumn
          threads={threads}
          emailState={data.email}
          notes={notes}
          onOpenEmail={(id) => navigate(threadPath(id))}
          onAddNote={() => setDrawer('note')}
          reply={<ReplyCard key={lead.id} to={lead.email} name={lead.sellerName} item={gearSummary(lead)} currentUserName={currentUserName} />}
          activity={<ActivityCard milestones={[{ id: 'request', at: lead.submittedAt, title: lead.byHand ? 'Lead added by hand' : 'Quote request received', detail: lead.note }]} contact={context.contact} onLog={() => setDrawer('log')} />}
        />
        <div className="min-w-0 space-y-5 lg:col-start-2 xl:col-start-auto">
          <PhotosCard photos={context.photos} added={images} failed={context.photosFailed} onAdd={() => setDrawer('photos')} />
          <SeenBeforeCard gear={lead.gear} others={others} contact={context.contact} contactFailed={context.contactFailed} onOpenLead={(id) => navigate(leadPath(id))} onOpenContact={(id) => navigate(`/crm/contacts/${encodeURIComponent(id)}`)} />
        </div>
      </div>

      {drawer === 'unqualified' ? <UnqualifiedDrawer name={leadName(lead)} reason={unqualifiedReason(lead)} isRequest={Boolean(request)} onSave={async (reason) => { await saveLead({ status: 'unqualified', reason }); setDrawer(null); }} onClose={closeDrawer} /> : null}
      {drawer === 'decline' ? <DeclineDrawer lead={lead} triage={data.triage?.get(lead.id)} value={data.values?.get(lead.id)} currentUserName={currentUserName} onDeclined={async (reason) => { await saveLead({ status: 'unqualified', reason }); setDrawer(null); }} onClose={closeDrawer} /> : null}
      {drawer === 'edit' ? <LeadFormDrawer leads={data.leads} editing={lead} onSave={async (details) => { await saveLead({ details }); setDrawer(null); }} onOpenLead={(id) => navigate(leadPath(id))} onClose={closeDrawer} /> : null}
      {drawer === 'deal' ? <DealFormDrawer title="New deal" subtitle={lead.byHand ? `From ${leadName(lead)}` : `From ${leadName(lead)}'s quote request`} initial={{ ...draftFromLead(lead), contactId }} onSave={async (draft) => navigate(dealPath((await crmAppApi.addCrmDeal(newDealInput(draft, lead.id))).id))} onClose={closeDrawer} /> : null}
      {drawer === 'note' ? <TeamNoteDrawer name={leadName(lead)} onSave={async (note) => { showExtras({ notes: { ready: true, rows: await crmAppApi.addCrmRecordNote('lead', lead.id, note) } }); setDrawer(null); }} onClose={closeDrawer} /> : null}
      {drawer === 'follow-up' ? <FollowUpDrawer name={leadName(lead)} onSave={async (followUp) => { showExtras({ followUps: { ready: true, rows: await crmAppApi.addCrmRecordFollowUp('lead', lead.id, followUp) } }); refreshDueFollowUps(); setDrawer(null); }} onClose={closeDrawer} /> : null}
      {drawer === 'photos' ? <AddPhotosDrawer name={leadName(lead)} onSave={async (file) => showExtras({ images: { ready: true, rows: await crmAppApi.addCrmRecordPhoto('lead', lead.id, file) } })} onClose={closeDrawer} /> : null}
      {drawer === 'log' ? <LogActivityDrawer name={leadName(lead)} contactId={contactId} onClose={closeDrawer} onSaved={() => { setDrawer(null); setContextAttempt((value) => value + 1); }} /> : null}
    </AppPageLayout>
  );
}

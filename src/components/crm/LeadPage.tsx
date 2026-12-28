import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { buildQuoteRequestPath } from '@/services/usedGearOperationalRouting';
import type { UserRole } from '@/stores/auth/authTypes';
import { AddPhotosDrawer } from './AddPhotosDrawer';
import { ConversationColumn } from './ConversationColumn';
import { threadPath } from './email';
import { ActivityCard, GearCard, LeadCard, PhotosCard, ReplyCard, SeenBeforeCard, SellerCard } from './leadParts';
import { CRM_LEADS_PATH, gearSummary, leadAge, leadName, leadPath, sameSeller } from './leads';
import { DealFormDrawer } from './DealForm';
import { LEAD_STATUS_LABELS, leadStatus } from './leadStatus';
import { LeadStatusDrawer } from './LeadStatusForm';
import { LogActivityDrawer } from './LogActivityForm';
import { LoadError, PanelMessage } from './pageParts';
import { draftFromLead } from './pipeline';
import { TeamNoteDrawer } from './TeamNotes';
import { useLeadContext, useLeads } from './useLeads';
import { useRecordExtras } from './useRecordExtras';
import { buildThreadLookup } from './waiting';

const buttonClass = 'inline-flex items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
const primaryClass = `${buttonClass} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)] hover:brightness-110`;

/** Signal Path CRM: one lead. The gear and seller on the left, the conversation in the middle, photos and history on the right. */
export function LeadPage({ currentUserRole, currentUserName, leadId }: { currentUserRole: UserRole; currentUserName?: string; leadId: string }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [contextAttempt, setContextAttempt] = useState(0);
  const [drawer, setDrawer] = useState<'log' | 'deal' | 'status' | 'note' | 'photos' | null>(null);
  const { data, failed } = useLeads(fullAccess, attempt);
  // An open lead wins when part of the same submission was already rejected.
  const lead = useMemo(() => data?.leads.find((item) => item.id === leadId) ?? null, [data, leadId]);
  const others = useMemo(() => (lead && data ? sameSeller(lead, data.leads) : []), [lead, data]);
  const context = useLeadContext(lead, contextAttempt);
  const { notes, images } = useRecordExtras('lead', lead?.id ?? null);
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

  const savedState = data.states?.get(lead.id);
  const status = leadStatus(lead, data.states);
  /** A lead added by hand has no quote request to accept or reject. */
  const request = lead.gear[0];

  return (
    <AppPageLayout className="!gap-5">
      {backButton}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="m-0 text-[0.7rem] font-bold uppercase tracking-[0.18em] text-[var(--accent)]">{LEAD_STATUS_LABELS[status]} lead · {leadAge(lead.submittedAt, new Date())}</p>
          <h2 className="font-display m-0 mt-1 text-[1.8rem] font-normal leading-[1.05] text-[var(--heading-ink)] [overflow-wrap:anywhere] sm:text-[2.3rem]">{leadName(lead)}</h2>
          <p className="m-0 mt-1.5 text-sm text-[var(--muted)]">{gearSummary(lead)}</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          {lead.phone ? <a href={`tel:${lead.phone}`} className={buttonClass}>Call</a> : null}
          <button type="button" onClick={() => setDrawer('status')} className={buttonClass}>Change status</button>
          <button type="button" onClick={() => setDrawer('deal')} className={request ? buttonClass : primaryClass}>Make a deal</button>
          {/* Accepting and rejecting stay on the intake form, so there is one place that changes an item's status. */}
          {request ? (
            <button type="button" onClick={() => navigate(buildQuoteRequestPath(request.recordId))} className={`${primaryClass} ${lead.phone ? '' : 'col-span-2'}`}>
              {lead.open ? 'Accept or reject' : 'Open request'}
            </button>
          ) : null}
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)_17rem]">
        <div className="min-w-0 space-y-5">
          {request ? <GearCard gear={lead.gear} /> : <LeadCard title="Gear"><p className="m-0 text-[0.95rem] font-semibold leading-snug text-[var(--ink)]">{gearSummary(lead)}</p></LeadCard>}
          <SellerCard lead={lead} />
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

      {drawer === 'status' ? <LeadStatusDrawer name={leadName(lead)} status={status} reason={savedState?.reason ?? lead.gear[0]?.reason ?? null} onClose={closeDrawer} /> : null}
      {drawer === 'deal' ? <DealFormDrawer title="New deal" subtitle={lead.byHand ? `From ${leadName(lead)}` : `From ${leadName(lead)}'s quote request`} initial={draftFromLead(lead)} onClose={closeDrawer} /> : null}
      {drawer === 'note' ? <TeamNoteDrawer name={leadName(lead)} onClose={closeDrawer} /> : null}
      {drawer === 'photos' ? <AddPhotosDrawer name={leadName(lead)} onClose={closeDrawer} /> : null}
      {drawer === 'log' ? <LogActivityDrawer name={leadName(lead)} contactId={contactId} onClose={closeDrawer} onSaved={() => { setDrawer(null); setContextAttempt((value) => value + 1); }} /> : null}
    </AppPageLayout>
  );
}

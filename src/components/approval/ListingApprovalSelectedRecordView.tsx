import { useState, type ReactNode } from 'react';
import { BackToolbarButton } from '@/components/app/BackToolbarButton';
import { displayValue } from '@/stores/approvalStore';
import type { AirtableRecord } from '@/types/airtable';

interface ListingApprovalSelectedRecordViewProps {
  selectedRecord: AirtableRecord;
  titleFieldName: string;
  eyebrowLabel?: string;
  showRecordHeader?: boolean;
  isApproved: boolean;
  showApprovalStateBadge?: boolean;
  saving: boolean;
  error: string | null;
  onBackToList: () => void;
  backToListLabel?: string;
  errorSurfaceClass: string;
  workflowSummary?: ReactNode;
  workflowDetails?: ReactNode;
  editor: ReactNode;
  alerts: ReactNode;
  actions: ReactNode;
  payloadPanels?: ReactNode;
}

export function ListingApprovalSelectedRecordView({
  selectedRecord,
  titleFieldName,
  eyebrowLabel = 'Listing Details',
  showRecordHeader = true,
  isApproved,
  showApprovalStateBadge = true,
  saving,
  error,
  onBackToList,
  backToListLabel,
  errorSurfaceClass,
  workflowSummary,
  workflowDetails,
  editor,
  alerts,
  actions,
  payloadPanels,
}: ListingApprovalSelectedRecordViewProps) {
  const [showPayloadPanels, setShowPayloadPanels] = useState(false);

  return (
    <>
      {showRecordHeader ? (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <BackToolbarButton
            label={backToListLabel ?? 'Back to Listings'}
            onClick={onBackToList}
            disabled={saving}
          />
          <div>
            <p className="m-0 text-[0.72rem] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">{eyebrowLabel}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h3 className="m-0 text-[1.08rem] font-semibold text-[var(--ink)]">{displayValue(selectedRecord.fields[titleFieldName])}</h3>
              {showApprovalStateBadge ? (
                <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-[0.06em] ${
                  isApproved
                    ? 'border border-emerald-400/35 bg-emerald-500/20 text-[var(--chip-success-ink)]'
                    : 'border border-amber-400/35 bg-amber-500/20 text-[var(--chip-warning-ink)]'
                }`}>
                  {isApproved ? 'Approved' : 'Unapproved'}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {error && (
        <section className={`${errorSurfaceClass} mb-4`}>
          <p className="m-0 font-bold text-[var(--error-text)]">Save Error</p>
          <p className="mt-2 text-[var(--error-text)]/85">{error}</p>
        </section>
      )}

      {workflowSummary}

      {editor}
      {alerts}
      <section id="listing-record-actions">
        {actions}
      </section>
      {workflowDetails ? (
        <section id="listing-workflow-details">
          {workflowDetails}
        </section>
      ) : null}
      {payloadPanels ? (
        <details
          className="mt-4 rounded-lg border border-[var(--line)] bg-white/5"
          open={showPayloadPanels}
        >
          <summary
            className="cursor-pointer select-none px-3 py-2 text-sm font-semibold text-[var(--ink)]"
            onClick={(event) => {
              event.preventDefault();
              setShowPayloadPanels((current) => !current);
            }}
          >
            API Payload Previews
          </summary>
          <div className="border-t border-[var(--line)] px-3 py-3">
            <p className="m-0 text-xs text-[var(--muted)]">
              Open to inspect exact request payloads, debug resolution details, and docs examples for the current listing.
            </p>
            {showPayloadPanels ? payloadPanels : null}
          </div>
        </details>
      ) : null}
    </>
  );
}
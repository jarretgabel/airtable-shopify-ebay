import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import { UsedGearTrashRouteCard } from '@/components/tabs/UsedGearTrashRouteCard';
import { tabFormControlBaseClass, tabSectionSurfaceClass, warningInlineBannerClass } from '@/components/tabs/uiClasses';
import type { IntakeTrashActions } from '@/hooks/useIntakeTrashActions';
import { applyUsedGearWorkflowNoteTemplate } from '@/services/usedGearWorkflowNoteTemplates';

interface IntakeTrashSectionProps {
  inTrash: boolean;
  actions: IntakeTrashActions;
  /** The form is saving; trash actions wait for it. */
  disabled?: boolean;
}

const secondaryButtonClass = 'inline-flex items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60';
const dangerButtonClass = 'inline-flex items-center justify-center rounded-xl border border-rose-300/35 bg-rose-500/15 px-4 py-2.5 text-sm font-semibold text-[var(--chip-danger-ink)] transition hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-60';

/** Trash for one intake item (#30): Send to Trash with a reason, or, once in Trash, Restore or Delete Permanently. */
export function IntakeTrashSection({ inTrash, actions, disabled }: IntakeTrashSectionProps) {
  const busy = disabled || actions.pending !== null;
  const errorBanner = actions.error ? <div className={warningInlineBannerClass}>{actions.error}</div> : null;

  if (!inTrash) {
    return (
      <div className="space-y-3">
        {errorBanner}
        <UsedGearTrashRouteCard
          description="Use this when the item should not continue. The reason is saved with the item."
          reason={actions.reason}
          onReasonChange={actions.setReason}
          onApplyTemplate={(templateValue) => actions.setReason(applyUsedGearWorkflowNoteTemplate(actions.reason, templateValue))}
          onSubmit={() => void actions.sendToTrash()}
          disabled={busy || actions.reason.trim().length === 0}
          textareaClassName={tabFormControlBaseClass}
          isSaving={actions.pending === 'trash'}
        />
      </div>
    );
  }

  return (
    <section className={tabSectionSurfaceClass} aria-label="Trash">
      <AppSectionTitle title="In Trash" titleClassName="text-lg" className="pt-0" />
      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
        Restore puts the item back in Pending Review; then pick a Workflow Status to accept it. Delete only when the item should leave the workflow for good.
      </p>
      {errorBanner ? <div className="mt-3">{errorBanner}</div> : null}
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className={secondaryButtonClass} disabled={busy} onClick={() => void actions.restore()}>
          {actions.pending === 'restore' ? 'Restoring...' : 'Restore'}
        </button>
        <button type="button" className={dangerButtonClass} disabled={busy} onClick={() => void actions.deletePermanently()}>
          {actions.pending === 'delete' ? 'Deleting...' : 'Delete Permanently'}
        </button>
      </div>
    </section>
  );
}

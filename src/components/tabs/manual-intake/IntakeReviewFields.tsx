import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import { StorageLocationInput } from '@/components/tabs/StorageLocationInput';
import { tabFormControlBaseClass, tabSectionSurfaceClass, tabTemplatePillClass } from '@/components/tabs/uiClasses';
import { applyUsedGearWorkflowNoteTemplate, getUsedGearWorkflowNoteTemplates } from '@/services/usedGearWorkflowNoteTemplates';

interface IntakeReviewFieldsProps {
  qualificationNotes: string;
  storageLocation: string;
  disabled?: boolean;
  onQualificationNotesChange: (value: string) => void;
  onStorageLocationChange: (value: string) => void;
}

/** The review fields that used to live on the Parking Lot record pages (#30); they save with the intake form. */
export function IntakeReviewFields({
  qualificationNotes,
  storageLocation,
  disabled,
  onQualificationNotesChange,
  onStorageLocationChange,
}: IntakeReviewFieldsProps) {
  return (
    <section className={tabSectionSurfaceClass} aria-label="Review">
      <AppSectionTitle title="Review" titleClassName="text-lg" className="pt-0" />
      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
        Saved with Save Intake. To accept the item or move it on, pick a Workflow Status below.
      </p>
      <div className="mt-4 grid gap-4">
        <label className="block">
          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">Qualification Notes</span>
          <textarea
            className={`mt-2 ${tabFormControlBaseClass}`}
            rows={4}
            value={qualificationNotes}
            disabled={disabled}
            onChange={(event) => onQualificationNotesChange(event.currentTarget.value)}
            placeholder="Optional: why this item belongs in the sellable workflow"
          />
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Qualification note templates">
          {getUsedGearWorkflowNoteTemplates('qualification').map((template) => (
            <button
              key={template.id}
              type="button"
              className={tabTemplatePillClass}
              disabled={disabled}
              onClick={() => onQualificationNotesChange(applyUsedGearWorkflowNoteTemplate(qualificationNotes, template.value))}
            >
              {template.label}
            </button>
          ))}
        </div>
        <StorageLocationInput value={storageLocation} disabled={disabled} onChange={onStorageLocationChange} />
      </div>
    </section>
  );
}

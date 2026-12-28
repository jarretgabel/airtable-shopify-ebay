import { useId } from 'react';
import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import { StorageLocationInput } from '@/components/tabs/StorageLocationInput';
import { tabFormControlBaseClass, tabFormHelpClass, tabSectionSurfaceClass, tabTemplatePillClass } from '@/components/tabs/uiClasses';
import { RETAIL_PRICE_HELP, RETAIL_PRICE_LABEL } from '@/services/retailPrice';
import { applyUsedGearWorkflowNoteTemplate, getUsedGearWorkflowNoteTemplates } from '@/services/usedGearWorkflowNoteTemplates';

interface IntakeReviewFieldsProps {
  qualificationNotes: string;
  storageLocation: string;
  retailPrice: string;
  disabled?: boolean;
  onQualificationNotesChange: (value: string) => void;
  onStorageLocationChange: (value: string) => void;
  onRetailPriceChange: (value: string) => void;
}

/** The review fields that used to live on the Parking Lot record pages (#30); they save with the intake form. */
export function IntakeReviewFields({
  qualificationNotes,
  storageLocation,
  retailPrice,
  disabled,
  onQualificationNotesChange,
  onStorageLocationChange,
  onRetailPriceChange,
}: IntakeReviewFieldsProps) {
  const retailPriceHelpId = useId();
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
        <div>
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">{RETAIL_PRICE_LABEL}</span>
            <input
              className={`mt-2 ${tabFormControlBaseClass}`}
              inputMode="decimal"
              value={retailPrice}
              disabled={disabled}
              aria-describedby={retailPriceHelpId}
              onChange={(event) => onRetailPriceChange(event.currentTarget.value)}
            />
          </label>
          <p id={retailPriceHelpId} className={tabFormHelpClass}>{RETAIL_PRICE_HELP}</p>
        </div>
      </div>
    </section>
  );
}

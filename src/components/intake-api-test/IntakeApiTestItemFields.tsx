import { JOTFORM_ITEM_SLOTS } from '@contracts/jotformIntakeFields';
import {
  INTAKE_TEST_ITEM_KEYS,
  INTAKE_TEST_ITEM_LABELS,
  type IntakeTestItem,
} from '@/services/intakeApiTest';
import { intakeInputClass, intakeLabelClass, intakeSecondaryButtonClass } from './intakeApiTestStyles';

interface IntakeApiTestItemFieldsProps {
  item: IntakeTestItem;
  index: number;
  canRemove: boolean;
  onChange: (id: string, key: keyof Omit<IntakeTestItem, 'id'>, value: string) => void;
  onRemove: (id: string) => void;
}

export function IntakeApiTestItemFields({ item, index, canRemove, onChange, onRemove }: IntakeApiTestItemFieldsProps) {
  const slot = JOTFORM_ITEM_SLOTS[index];
  const fieldId = (key: string) => `intake-test-${item.id}-${key}`;

  return (
    <fieldset className="rounded-xl border border-[var(--line)] p-4">
      <legend className="px-1 text-sm font-semibold text-[var(--ink)]">Item {index + 1}</legend>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[0.76rem] text-[var(--muted)]">Sent as JotForm slot {slot.slotIndex} ({slot.brand}, {slot.model}, …)</p>
        {canRemove ? (
          <button type="button" onClick={() => onRemove(item.id)} className={intakeSecondaryButtonClass}>
            Remove item
          </button>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {INTAKE_TEST_ITEM_KEYS.map((key) => (
          <label key={key} htmlFor={fieldId(key)} className="space-y-1.5">
            <span className={intakeLabelClass}>{INTAKE_TEST_ITEM_LABELS[key]}</span>
            <input
              id={fieldId(key)}
              type="text"
              value={item[key]}
              onChange={(event) => onChange(item.id, key, event.target.value)}
              className={intakeInputClass}
            />
            <span className="block font-mono text-[0.7rem] text-[var(--muted)]">{slot[key]}</span>
          </label>
        ))}
        <label htmlFor={fieldId('pictures')} className="space-y-1.5 sm:col-span-2">
          <span className={intakeLabelClass}>Picture URLs (one per line, public https)</span>
          <textarea
            id={fieldId('pictures')}
            rows={2}
            value={item.pictureUrls}
            onChange={(event) => onChange(item.id, 'pictureUrls', event.target.value)}
            className={intakeInputClass}
          />
          <span className="block font-mono text-[0.7rem] text-[var(--muted)]">{slot.pictures}</span>
        </label>
      </div>
    </fieldset>
  );
}

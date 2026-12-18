import type { ReactNode } from 'react';
import { SELLER_AUDIOGON_RATING_LABEL } from '@contracts/audiogonRating';
import { IntakeSnapshotSection, type IntakeSnapshotCard, type IntakeSnapshotField } from '@/components/tabs/IntakeSnapshotSection';
import { useItemFieldVisibility } from '@/hooks/useItemFieldVisibility';

export interface WorkflowFormSnapshotValues {
  cost?: string;
  sku: string;
  make: string;
  model: string;
  componentType: string;
  originalBox: string;
  manual: string;
  remote: string;
  powerCable: string;
  additionalItems: string;
  /** Our Audiogon Rating; left out on Photography, where it does not show. */
  audiogonRating?: string;
}

export interface WorkflowFormSnapshotSectionProps {
  values: WorkflowFormSnapshotValues;
  /** The seller's Audiogon Rating from the Quote Request (stored as Customer Cosmetic Notes); its card is hidden when not given. */
  customerCosmeticNotes?: string;
  inventoryNotes: string;
  omittedFieldKeys?: Array<keyof WorkflowFormSnapshotValues>;
  extraCards?: IntakeSnapshotCard[];
  className?: string;
  title?: string;
  children?: ReactNode;
}

const BASE_SNAPSHOT_FIELDS: Array<{
  label: string;
  key: keyof WorkflowFormSnapshotValues;
  description?: string;
}> = [
  { label: 'Cost', key: 'cost' },
  { label: 'SKU', key: 'sku' },
  { label: 'Make', key: 'make' },
  { label: 'Model', key: 'model' },
  { label: 'Component Type', key: 'componentType' },
  { label: 'Original Box', key: 'originalBox' },
  { label: 'Manual', key: 'manual' },
  { label: 'Remote', key: 'remote' },
  { label: 'Power Cable', key: 'powerCable' },
  { label: 'Additional Items', key: 'additionalItems' },
  { label: 'Our Audiogon Rating', key: 'audiogonRating' },
];

export function WorkflowFormSnapshotSection({
  values,
  customerCosmeticNotes,
  inventoryNotes,
  omittedFieldKeys = [],
  extraCards = [],
  className,
  title,
  children,
}: WorkflowFormSnapshotSectionProps) {
  const canViewField = useItemFieldVisibility();
  const omittedFieldSet = new Set(omittedFieldKeys);
  const fields: IntakeSnapshotField[] = BASE_SNAPSHOT_FIELDS
    .filter((field) => !omittedFieldSet.has(field.key) && canViewField(field.label))
    .map((field) => ({
      label: field.label,
      value: values[field.key] ?? '',
      description: field.description,
    }));

  return (
    <IntakeSnapshotSection
      fields={fields}
      cards={[
        ...(customerCosmeticNotes === undefined
          ? []
          : [{ title: SELLER_AUDIOGON_RATING_LABEL, value: customerCosmeticNotes, emptyValue: 'None provided' }]),
        { title: 'Inventory Notes', value: inventoryNotes, emptyValue: 'No inventory notes available.' },
        ...extraCards,
      ]}
      className={className}
      title={title}
    >
      {children}
    </IntakeSnapshotSection>
  );
}
import { buildUsedGearItemTitle, resolveUsedGearItemTitleForSave, type UsedGearItemTitleInput } from '../../aws/src/shared/contracts/usedGearItemTitle';

function readFieldValue(fields: Record<string, unknown>, fieldName: string): string {
  const value = fields[fieldName];
  if (value == null) {
    return '';
  }

  if (typeof value === 'string') {
    return value.trim();
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  if (Array.isArray(value)) {
    const firstString = value.find((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
    return firstString?.trim() ?? '';
  }

  if (typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') {
      return value.text.trim();
    }

    if ('name' in value && typeof value.name === 'string') {
      return value.name.trim();
    }
  }

  return String(value).trim();
}

export function getUsedGearRecordItemTitle(fields: Record<string, unknown>): string {
  const existingItemTitle = readFieldValue(fields, 'Item Title');
  if (existingItemTitle) {
    return existingItemTitle;
  }

  return buildUsedGearItemTitle({
    make: readFieldValue(fields, 'Make'),
    model: readFieldValue(fields, 'Model'),
    componentType: readFieldValue(fields, 'Component Type'),
    serialNumber: readFieldValue(fields, 'Serial Number'),
    jotFormSubmissionId: readFieldValue(fields, 'JotForm Submission ID'),
    pickUpId: readFieldValue(fields, 'Pick Up ID'),
  });
}

/** Title for saving form values onto an existing item, keeping a title staff wrote themselves. */
export function resolveRecordItemTitleForSave(
  record: { id: string; fields: Record<string, unknown> },
  next: UsedGearItemTitleInput,
): string {
  return resolveUsedGearItemTitleForSave({
    recordId: record.id,
    currentTitle: readFieldValue(record.fields, 'Item Title'),
    current: {
      make: readFieldValue(record.fields, 'Make'),
      model: readFieldValue(record.fields, 'Model'),
      componentType: readFieldValue(record.fields, 'Component Type'),
    },
    next,
  });
}

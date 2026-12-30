export interface UsedGearItemTitleInput {
  make?: string | null;
  model?: string | null;
  componentType?: string | null;
  serialNumber?: string | null;
  jotFormSubmissionId?: string | null;
  pickUpId?: string | null;
}

function trimValue(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function removeRepeatedPrefix(value: string, prefix: string): string {
  const trimmedValue = trimValue(value);
  const trimmedPrefix = trimValue(prefix);
  if (!trimmedValue || !trimmedPrefix) {
    return trimmedValue;
  }

  const repeatedPrefixPattern = new RegExp(`^${escapeRegExp(trimmedPrefix)}(?:\s+|[-/])+`, 'i');
  return trimmedValue.replace(repeatedPrefixPattern, '').trim() || trimmedValue;
}

function buildTitleBase(input: UsedGearItemTitleInput): string {
  const make = trimValue(input.make);
  const model = removeRepeatedPrefix(trimValue(input.model), make);
  const componentType = trimValue(input.componentType);
  const primaryParts = [make, model].filter(Boolean);

  if (primaryParts.length > 0) {
    return primaryParts.join(' ');
  }

  if (make && componentType) {
    return `${make} ${componentType}`;
  }

  if (model && componentType) {
    return `${model} ${componentType}`;
  }

  if (componentType) {
    return componentType;
  }

  return 'Item';
}

/** Drops the " - M98zWyDjWKmRGw" record ID that saves used to add to every title. */
function stripRecordId(title: string, recordId: string): string {
  const shortId = recordId.trim().replace(/^rec[-_]?/i, '');
  const trimmedTitle = title.trim();
  if (!shortId) return trimmedTitle;
  return trimmedTitle.replace(new RegExp(`\\s+-\\s+${escapeRegExp(shortId)}$`), '').trim();
}

export function buildUsedGearItemTitle(input: UsedGearItemTitleInput): string {
  return buildTitleBase(input);
}

/** The title to save when an item's details change: follows make and model, unless staff wrote their own title. */
export function resolveUsedGearItemTitleForSave({ recordId, currentTitle, current, next }: {
  recordId: string;
  currentTitle: string;
  current: UsedGearItemTitleInput;
  next: UsedGearItemTitleInput;
}): string {
  const savedTitle = stripRecordId(currentTitle, recordId);
  const isStaffTitle = savedTitle !== '' && savedTitle !== buildUsedGearItemTitle(current);
  return isStaffTitle ? savedTitle : buildUsedGearItemTitle(next);
}

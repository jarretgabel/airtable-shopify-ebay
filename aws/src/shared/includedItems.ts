/**
 * What an item comes with (box, manual, remote, power cable) and the keyword fields that describe its features.
 * One rule set for the Postgres query, the Airtable fallback, the list pages and the assistant, so they agree.
 */

export const INCLUDED_ITEM_KEYS = ['box', 'manual', 'remote', 'powerCable'] as const;
export type IncludedItemKey = (typeof INCLUDED_ITEM_KEYS)[number];
export type InclusionStatus = 'has' | 'missing' | 'unknown';

export const INCLUDED_ITEM_FIELDS: Record<IncludedItemKey, string> = {
  box: 'Original Box',
  manual: 'Manual',
  remote: 'Remote',
  powerCable: 'Power Cable',
};

export const INCLUDED_ITEM_LABELS: Record<IncludedItemKey, string> = {
  box: 'Box',
  manual: 'Manual',
  remote: 'Remote',
  powerCable: 'Power cable',
};

/** Lower-cased select values that mean the item comes with it. "Other (describe in notes)" stays unknown. */
export const INCLUDED_POSITIVE_VALUES = ['yes', 'included', 'y', 'true'] as const;
const INCLUDED_NEGATIVE_VALUES = new Set(['no', 'n/a', 'na', 'none', 'not included', 'missing', 'false']);

/** Notes that can say a box marked "Yes" is not usable. */
export const BOX_CONDITION_NOTE_FIELDS = [
  'Additional Items',
  'Inventory Notes',
  'Customer Inclusion Notes',
  'Internal Inclusion Notes',
  'Testing Notes',
  'Testing Cosmetic Notes',
  'Photography Cosmetic Notes',
  'Internal Cosmetic Notes',
] as const;

/**
 * A box noted as unusable does not count as "has a box"; mild wear ("a little rough") still does.
 * Written to mean the same in JavaScript (flag i) and Postgres (~*): no \b, no lookarounds.
 * Clauses stop at . , ; so "Original box, broken tonearm" is not read as a broken box.
 */
export const UNUSABLE_BOX_PATTERN = [
  'box(es)?[^.,;]{0,25}(unusable|not usable|unsalvageable|destroyed|trashed|discarded|thrown out|ruined|falling apart|crushed|broken|badly damaged|heavily damaged|severely damaged|too damaged)',
  '(unusable|not usable|destroyed|ruined|crushed|broken|badly damaged|heavily damaged|severely damaged)[^.,;]{0,15}box',
].join('|');

const UNUSABLE_BOX_REGEX = new RegExp(UNUSABLE_BOX_PATTERN, 'i');

/** Separator used to join notes, in JS and SQL, so a match never spans two fields. */
export const NOTE_JOIN_SEPARATOR = '. ';

/**
 * Listing text searched for feature keywords ("stands", "walnut case", "phono stage").
 * Kept short on purpose: each field adds a LIKE per search word in Postgres. HTML bodies are left out
 * because markup ("box-shadow") would match.
 */
export const FEATURE_SEARCH_FIELDS = [
  'SKU',
  'Item Title',
  'Make',
  'Model',
  'Component Type',
  'Additional Items',
  'Key Features (Key, Value)',
  'Description',
  'Customer Inclusion Notes',
  'Internal Inclusion Notes',
] as const;

/** Fields a caller must load for {@link getInclusionStatus} to work on a projected record. */
export const INCLUDED_ITEM_READ_FIELDS = [...Object.values(INCLUDED_ITEM_FIELDS), ...BOX_CONDITION_NOTE_FIELDS];

const KEY_ALIASES: Record<string, IncludedItemKey> = {
  box: 'box',
  boxes: 'box',
  'original box': 'box',
  originalbox: 'box',
  manual: 'manual',
  manuals: 'manual',
  'owners manual': 'manual',
  "owner's manual": 'manual',
  remote: 'remote',
  remotes: 'remote',
  'remote control': 'remote',
  powercable: 'powerCable',
  'power cable': 'powerCable',
  'power cord': 'powerCable',
  'power-cable': 'powerCable',
  power_cable: 'powerCable',
};

function textValues(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  if (Array.isArray(value)) return value.flatMap(textValues);
  if (typeof value === 'object') {
    const name = (value as { name?: unknown; text?: unknown }).name ?? (value as { text?: unknown }).text;
    return typeof name === 'string' ? [name] : [];
  }
  return [String(value)];
}

/** Maps "box", "Original Box", "power cord" and the like to keys; returns the keys and anything it did not recognise. */
export function parseIncludedItemKeys(input: unknown): { keys: IncludedItemKey[]; unknown: string[] } {
  const raw = Array.isArray(input) ? input.flatMap(textValues) : typeof input === 'string' ? input.split(',') : [];
  const keys: IncludedItemKey[] = [];
  const unknown: string[] = [];
  for (const item of raw) {
    const normalized = item.trim().toLowerCase();
    if (!normalized) continue;
    const key = KEY_ALIASES[normalized] ?? INCLUDED_ITEM_KEYS.find((candidate) => candidate.toLowerCase() === normalized);
    if (key) {
      if (!keys.includes(key)) keys.push(key);
    } else {
      unknown.push(item.trim());
    }
  }
  return { keys, unknown };
}

export function isBoxNotedUnusable(fields: Record<string, unknown>): boolean {
  const notes = BOX_CONDITION_NOTE_FIELDS.flatMap((name) => textValues(fields[name])).join(NOTE_JOIN_SEPARATOR);
  return notes.length > 0 && UNUSABLE_BOX_REGEX.test(notes);
}

export function getInclusionStatus(fields: Record<string, unknown>, key: IncludedItemKey): InclusionStatus {
  const values = textValues(fields[INCLUDED_ITEM_FIELDS[key]]).map((value) => value.trim().toLowerCase()).filter(Boolean);
  if (values.some((value) => (INCLUDED_POSITIVE_VALUES as readonly string[]).includes(value))) {
    return key === 'box' && isBoxNotedUnusable(fields) ? 'missing' : 'has';
  }
  if (values.length > 0 && values.every((value) => INCLUDED_NEGATIVE_VALUES.has(value))) return 'missing';
  return 'unknown';
}

/** True when the item comes with every listed key. No keys means no filter. */
export function hasIncludedItems(fields: Record<string, unknown>, keys: readonly IncludedItemKey[]): boolean {
  return keys.every((key) => getInclusionStatus(fields, key) === 'has');
}

export function listIncludedItems(fields: Record<string, unknown>): IncludedItemKey[] {
  return INCLUDED_ITEM_KEYS.filter((key) => getInclusionStatus(fields, key) === 'has');
}

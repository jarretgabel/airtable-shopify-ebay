import { DEAL_STAGES, REASON_STAGES, type CrmDeal, type DealFields, type DealStage, type DealTrack, type NewDeal } from '../../db/crmDeals.js';
import { invalid, optionalEmail, optionalText } from './leadInput.js';
import { requireText, UUID } from './shared.js';

type Body = Record<string, unknown>;
/** The most a whole-number database column can hold. */
const MAX_CENTS = 2_147_483_647;

function optionalUuid(value: unknown, label: string): string | null {
  const id = optionalText(value, label, 36);
  if (id && !UUID.test(id)) throw invalid(`${label} is not valid`);
  return id;
}

function optionalCents(value: unknown): number | null {
  if (value == null) return null;
  if (!Number.isInteger(value) || Number(value) < 0 || Number(value) > MAX_CENTS) throw invalid('valueCents must be a whole number of cents');
  return Number(value);
}

function optionalDay(value: unknown): string | null {
  const day = optionalText(value, 'expectedOn', 10);
  if (!day) return null;
  const at = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day) throw invalid('expectedOn is not a valid date');
  return day;
}

function parseTrack(value: unknown): DealTrack {
  if (value !== 'buy' && value !== 'sell') throw invalid('track must be buy or sell');
  return value;
}

const PARSERS: { [K in keyof DealFields]: (value: unknown) => DealFields[K] } = {
  track: parseTrack,
  stage: (value) => requireText(value, 'stage', 40) as DealStage,
  closeReason: (value) => optionalText(value, 'closeReason', 200),
  title: (value) => requireText(value, 'title', 140),
  valueCents: optionalCents,
  expectedOn: optionalDay,
  contactId: (value) => optionalUuid(value, 'contactId'),
  personName: (value) => optionalText(value, 'personName', 200),
  owner: (value) => optionalEmail(value, 'owner'),
  nextStep: (value) => optionalText(value, 'nextStep', 500),
  source: (value) => optionalText(value, 'source', 100),
  notes: (value) => optionalText(value, 'notes', 2000),
};

function checkStage({ track, stage, closeReason }: Pick<DealFields, 'track' | 'stage' | 'closeReason'>): void {
  if (!(DEAL_STAGES[track] as readonly string[]).includes(stage)) throw invalid('This stage is not on this track');
  if (REASON_STAGES.includes(stage) && !closeReason) throw invalid('closeReason is required');
}

export function parseNewDeal(body: Body): { deal: NewDeal; leadKey: string | null } {
  const fields = Object.fromEntries(Object.entries(PARSERS).map(([key, parse]) => [key, parse(body[key])])) as unknown as DealFields;
  checkStage(fields);
  if (!fields.contactId && !fields.personName) throw invalid('Say who the deal is with');
  const items = body.itemRecordIds ?? [];
  if (!Array.isArray(items) || items.length > 100) throw invalid('itemRecordIds must be a list of up to 100 records');
  return {
    deal: {
      ...fields,
      closeReason: REASON_STAGES.includes(fields.stage) ? fields.closeReason : null,
      email: optionalEmail(body.email, 'email'),
      phone: optionalText(body.phone, 'phone', 40),
      inquiryId: optionalUuid(body.inquiryId, 'inquiryId'),
      itemRecordIds: [...new Set(items.map((item) => requireText(item, 'itemRecordId', 100)))],
    },
    leadKey: optionalText(body.leadKey, 'leadKey', 200),
  };
}

/** Only the fields that were sent, checked against the deal as it is now. */
export function parseDealChanges(body: Body, before: CrmDeal): Partial<DealFields> {
  const changes = Object.fromEntries(
    Object.entries(PARSERS).filter(([key]) => body[key] !== undefined).map(([key, parse]) => [key, parse(body[key])]),
  ) as Partial<DealFields>;
  if (Object.keys(changes).length === 0) throw invalid('Nothing to save');
  const stage = changes.stage ?? before.stage;
  // A reason given for one kind of close doesn't carry over to another.
  const closeReason = changes.closeReason === undefined && stage === before.stage ? before.closeReason : changes.closeReason ?? null;
  checkStage({ track: changes.track ?? before.track, stage, closeReason });
  return changes;
}

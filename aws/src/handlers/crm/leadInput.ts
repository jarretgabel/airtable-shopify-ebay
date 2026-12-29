import { INTERACTION_KINDS, type InteractionKind } from '../../db/crm.js';
import { CLOSED_STAGES, DEAL_STAGES } from '../../db/crmDeals.js';
import { LEAD_STATUSES, type HandLeadInput, type LeadChanges, type LeadStatus } from '../../db/crmLeads.js';
import { TRIAGE_FEEDBACK, type TriageFeedback } from '../../db/crmLeadTriage.js';
import { VALUE_RATINGS, type ValueRating } from '../../db/crmLeadValues.js';
import { OPTION_KINDS, type OptionInput, type OptionKind } from '../../db/crmOptions.js';
import { badRequest, requireText } from './shared.js';

type Body = Record<string, unknown>;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OPEN_BUY_STAGES: readonly string[] = DEAL_STAGES.buy.filter((stage) => !CLOSED_STAGES.includes(stage));

export const invalid = (message: string) => badRequest(message, 'CRM_INVALID_BODY');

export function optionalText(value: unknown, label: string, maxLength: number): string | null {
  return value == null || value === '' ? null : requireText(value, label, maxLength);
}

export function optionalEmail(value: unknown, label: string): string | null {
  const email = optionalText(value, label, 254)?.toLowerCase() ?? null;
  if (email && !EMAIL.test(email)) throw invalid(`${label} is not a valid email`);
  return email;
}

/** "converted" is left out on purpose: making the deal sets it. */
export function parseLeadChanges(body: Body): LeadChanges & { details?: HandLeadInput } {
  const changes: LeadChanges & { details?: HandLeadInput } = {};
  if (body.status !== undefined) {
    if (!LEAD_STATUSES.includes(body.status as LeadStatus) || body.status === 'converted') throw invalid('status is not supported');
    changes.status = body.status as LeadStatus;
    if (changes.status === 'unqualified') changes.reason = requireText(body.reason, 'reason', 200);
  } else if (body.reason !== undefined) {
    throw invalid('reason needs a status');
  }
  if (body.details !== undefined) {
    if (!body.details || typeof body.details !== 'object' || Array.isArray(body.details)) throw invalid('details must be an object');
    changes.details = parseHandLead(body.details as Body);
  }
  if (body.owner !== undefined) changes.owner = optionalEmail(body.owner, 'owner');
  if (Object.keys(changes).length === 0) throw invalid('Nothing to save');
  return changes;
}

export function parseHandLead(body: Body): HandLeadInput {
  const lead = {
    title: requireText(body.title, 'title', 140),
    personName: requireText(body.personName, 'personName', 200),
    email: optionalEmail(body.email, 'email'),
    phone: optionalText(body.phone, 'phone', 40),
    zipCode: optionalText(body.zipCode, 'zipCode', 10),
    source: requireText(body.source, 'source', 100),
  };
  if (!lead.email && !lead.phone) throw invalid('Add a phone number or an email');
  return lead;
}

/** Null takes the answer back. */
export function parseTriageFeedback(body: Body): TriageFeedback | null {
  if (body.feedback !== null && !TRIAGE_FEEDBACK.includes(body.feedback as TriageFeedback)) throw invalid('feedback is not supported');
  return body.feedback as TriageFeedback | null;
}

/** Null takes the answer back. A better figure only goes with a thumbs down. */
export function parseValueFeedback(body: Body): { rating: ValueRating; value: number | null } | null {
  if (body.rating === null) return null;
  if (!VALUE_RATINGS.includes(body.rating as ValueRating)) throw invalid('rating is not supported');
  const value = body.value ?? null;
  if (value !== null && (body.rating !== 'down' || !Number.isInteger(value) || Number(value) < 1 || Number(value) > 1_000_000)) throw invalid('value must be a whole number of dollars, up to 1,000,000');
  return { rating: body.rating as ValueRating, value: value as number | null };
}

export function parseInteraction(body: Body): { kind: InteractionKind; summary: string; important: boolean; mentions: string[] } {
  const kind = (body.kind ?? 'note') as InteractionKind;
  if (!INTERACTION_KINDS.includes(kind)) throw invalid('kind is not supported');
  if (body.important !== undefined && typeof body.important !== 'boolean') throw invalid('important must be true or false');
  const mentions = body.mentions ?? [];
  if (!Array.isArray(mentions) || mentions.length > 20) throw invalid('mentions must be a list of up to 20 emails');
  const emails = mentions.map((value) => {
    const email = optionalEmail(value, 'mention');
    if (!email) throw invalid('mention is required');
    return email;
  });
  return { kind, summary: requireText(body.summary, 'summary'), important: body.important === true, mentions: [...new Set(emails)] };
}

/** A reminder on a lead or deal. */
export function parseFollowUp(body: Body): { dueAt: string; note: string; owner: string | null } {
  const due = new Date(typeof body.dueAt === 'string' ? body.dueAt : '');
  if (Number.isNaN(due.getTime())) throw invalid('dueAt must be a valid date');
  return { dueAt: due.toISOString(), note: requireText(body.note, 'note'), owner: optionalEmail(body.owner, 'owner') };
}

/** How many days ahead to list follow-ups; 0 (the default) is only what is due already. */
export function parseDaysAhead(value: string | undefined): number {
  const days = Number(value ?? 0);
  if (!Number.isInteger(days) || days < 0 || days > 90) throw invalid('days must be 0 to 90');
  return days;
}

/** One whole list from CRM settings: `[{ value }]`, or `[{ value, followUpDays }]` for the deal stages. */
export function parseOptions(kind: unknown, body: Body): { kind: OptionKind; entries: OptionInput[] } {
  if (!OPTION_KINDS.includes(kind as OptionKind)) throw invalid('This list is not supported');
  if (!Array.isArray(body.entries) || body.entries.length === 0 || body.entries.length > 100) throw invalid('entries must have 1 to 100 rows');
  const entries = body.entries.map((entry: Body | null): OptionInput => {
    const value = requireText(entry?.value, 'value', 200);
    if (kind !== 'deal-stage') return { value, followUpDays: null };
    const days = entry?.followUpDays;
    if (!OPEN_BUY_STAGES.includes(value)) throw invalid('This stage has no follow-up timing');
    if (!Number.isInteger(days) || Number(days) < 1 || Number(days) > 365) throw invalid('followUpDays must be 1 to 365');
    return { value, followUpDays: Number(days) };
  });
  if (new Set(entries.map((entry) => entry.value.toLowerCase())).size < entries.length) throw invalid('Two entries are the same');
  return { kind: kind as OptionKind, entries };
}

export function parseDateParam(value: string | undefined, label: string): string | null {
  if (!value) return null;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) throw badRequest(`${label} is not a valid date`, 'CRM_INVALID_PARAM');
  return at.toISOString();
}

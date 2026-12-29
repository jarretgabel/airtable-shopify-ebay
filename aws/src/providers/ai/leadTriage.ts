import { askForJson, unusableAnswer, type TokenUsage } from './jsonAnswer.js';
import { LEAD_TRIAGE_SYSTEM_PROMPT } from './leadTriagePrompt.js';

/** Its own model on purpose: ANTHROPIC_MODEL also writes the listing copy, and the accuracy was measured on this one. */
export const LEAD_TRIAGE_MODEL = 'claude-opus-5-6';

export const TRIAGE_REASONS = [
  'wanted', 'unsure', 'not-hi-fi', 'low-value', 'mass-market', 'poor-condition', 'too-niche', 'not-a-lead',
] as const;
export type TriageReason = (typeof TRIAGE_REASONS)[number];

export interface TriageItem {
  make: string | null;
  model: string | null;
  condition: string | null;
  issues: string | null;
  included: string | null;
  originalBox: string | null;
  originalOwner: string | null;
  smoke: string | null;
}

export interface TriageLead {
  region: string | null;
  items: TriageItem[];
  /** What we know about the seller (name, email, phone, zip, town). Never sent; used to take it out of their notes. */
  sellerDetails: Array<string | null>;
}

export interface TriageVerdict {
  /** 0 to 100: how likely the team is to want this lead. */
  keepScore: number;
  reason: TriageReason;
  explanation: string;
  usage: TokenUsage;
}

const REGIONS = ['Greater NYC', 'Ship to StereoBuyers', 'Florida', 'Colorado', 'California Bay Area'];
const MAX_NOTE = 1500;
const MAX_ITEMS = 12;
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Takes contact details, links, street addresses and the seller's own details out of free text. */
export function removePersonalDetails(text: string, sellerDetails: Array<string | null> = []): string {
  const words = sellerDetails.flatMap((value) => (value ?? '').trim().split(/[\s,]+/)).filter((word) => word.length >= 3);
  let clean = text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[removed]')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, '[removed]')
    .replace(/(?:\+?1[-. ]?)?\(?\b\d{3}\)?[-. ]?\d{3}[-. ]?\d{4}\b/g, '[removed]')
    .replace(/\b\d{1,5}\s+(?:[A-Za-z0-9.]+\s+){1,3}(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|blvd|boulevard|court|ct|place|pl)\b\.?/gi, '[removed]');
  clean = clean.replace(/\b(thanks(?: again| so much)?|thank you|regards|sincerely|cheers|best)([,.!\s-]+)[A-Z][a-z]+(?:\s+[A-Z][a-z]*\.?)?\s*$/i, '$1$2[removed]');
  for (const word of new Set(words)) clean = clean.replace(new RegExp(`(?<![\\w])${escapeRegExp(word)}(?![\\w])`, 'gi'), '[removed]');
  return clean;
}

/** Exactly what is sent about a lead. */
export function describeLead(lead: TriageLead): string {
  const note = (value: string | null) => (value?.trim() ? removePersonalDetails(value.trim(), lead.sellerDetails).slice(0, MAX_NOTE) : null);
  // Seller names are not taken out of the gear itself, or a seller called Mark would hide a Mark Levinson amp.
  const gear = (value: string | null) => (value?.trim() ? removePersonalDetails(value.trim()).slice(0, 200) : null);
  const items = lead.items.slice(0, MAX_ITEMS).map((item, index) => [
    `Item ${index + 1}: ${[gear(item.make), gear(item.model)].filter(Boolean).join(' / ') || 'not given'}`,
    ...([
      ['Condition', note(item.condition)], ['Issues', note(item.issues)], ['Included and other notes', note(item.included)],
      ['Original box', note(item.originalBox)], ['Original owner', note(item.originalOwner)], ['Smoke', note(item.smoke)],
    ] as const).filter(([, value]) => value).map(([label, value]) => `  ${label}: ${value}`),
  ].join('\n'));
  if (lead.items.length > MAX_ITEMS) items.push(`(and ${lead.items.length - MAX_ITEMS} more items)`);
  const region = lead.region && REGIONS.includes(lead.region.trim()) ? lead.region.trim() : 'not given';
  return [`Drop-off choice: ${region}`, ...items].join('\n');
}

const SCHEMA = {
  type: 'object',
  properties: {
    explanation: { type: 'string', description: 'One plain sentence, under 25 words, on what decided it.' },
    reason: { type: 'string', enum: TRIAGE_REASONS },
    keep_score: { type: 'integer', description: '0 to 100: how likely the team wants this lead.' },
  },
  required: ['explanation', 'reason', 'keep_score'],
  additionalProperties: false,
};

const LABEL = 'Lead triage';
const invalidAnswer = (detail: string) => unusableAnswer(LABEL, detail);

export function parseTriageAnswer(text: string): Omit<TriageVerdict, 'usage'> {
  let answer: { keep_score?: unknown; reason?: unknown; explanation?: unknown };
  try { answer = JSON.parse(text); } catch { throw invalidAnswer('not JSON'); }
  const { keep_score: score, reason, explanation } = answer ?? {};
  if (!Number.isInteger(score) || (score as number) < 0 || (score as number) > 100) throw invalidAnswer('score out of range');
  if (!TRIAGE_REASONS.includes(reason as TriageReason)) throw invalidAnswer('unknown reason');
  if (typeof explanation !== 'string' || !explanation.trim()) throw invalidAnswer('no explanation');
  return { keepScore: score as number, reason: reason as TriageReason, explanation: explanation.trim().slice(0, 300) };
}

/** Asks for one lead. Throws when there is no clear answer, and the caller then leaves the lead unmarked. */
export async function triageLead(lead: TriageLead, model = LEAD_TRIAGE_MODEL, system = LEAD_TRIAGE_SYSTEM_PROMPT): Promise<TriageVerdict> {
  const { text, usage } = await askForJson({ model, system, schema: SCHEMA, content: `<lead>\n${describeLead(lead)}\n</lead>`, label: LABEL });
  return { ...parseTriageAnswer(text), usage };
}

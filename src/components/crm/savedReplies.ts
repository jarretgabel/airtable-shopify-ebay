/**
 * Signal Path CRM: saved replies for the questions RAV gets over and over.
 * The app has a starter set; the team's edits and own replies are saved over it. The starter wording is a draft: anything in
 * [square brackets] is a fact RAV has to fill in (we don't guess their policies). Replies are copied or opened
 * in the person's own email; nothing is sent from the app.
 */
import type { CrmReply, CrmReplyCategory } from '@/services/app-api/crm';
import { splitName } from './contactProfile';

export const CRM_REPLIES_PATH = '/crm/replies';

export type ReplyCategory = CrmReplyCategory;

export const REPLY_CATEGORIES: ReplyCategory[] = ['buying', 'selling-to-us', 'shipping', 'general'];

export const REPLY_CATEGORY_LABELS: Record<ReplyCategory, string> = {
  buying: 'Buying from us',
  'selling-to-us': 'Selling to us',
  shipping: 'Shipping and pickup',
  general: 'General',
};

export interface SavedReply {
  /** A starter reply keeps its built-in id after the team edits it. */
  id: string;
  /** The saved row, when there is one. */
  rowId?: string;
  starterKey?: string;
  title: string;
  category: ReplyCategory;
  subject: string;
  body: string;
}

/** Fields a reply can use: {first_name}, {item}, {my_name}. */
export const REPLY_FIELDS = ['first_name', 'item', 'my_name'] as const;
export type ReplyField = (typeof REPLY_FIELDS)[number];

export const STARTER_REPLIES: SavedReply[] = [
  {
    id: 'still-available',
    title: 'Yes, it\'s still available',
    category: 'buying',
    subject: 'Re: {item}',
    body: 'Hi {first_name},\n\nThanks for asking. Yes, the {item} is still available. [Add condition notes or a link to the listing.]\n\nHappy to answer anything else or send more photos.\n\n{my_name}\nResolution AV',
  },
  {
    id: 'sold',
    title: 'Sorry, it sold',
    category: 'buying',
    subject: 'Re: {item}',
    body: 'Hi {first_name},\n\nThanks for your interest. The {item} has sold. If you\'d like, we can let you know when a similar one comes in. Just tell us what you\'re looking for.\n\n{my_name}\nResolution AV',
  },
  {
    id: 'make-offer',
    title: 'Price or offer question',
    category: 'buying',
    subject: 'Re: {item}',
    body: 'Hi {first_name},\n\nThanks for your note about the {item}. [Our answer on price or your offer.]\n\n{my_name}\nResolution AV',
  },
  {
    id: 'send-photos',
    title: 'Selling us gear: send photos',
    category: 'selling-to-us',
    subject: 'Re: selling your gear',
    body: 'Hi {first_name},\n\nThanks for thinking of us. To give you an offer, please reply with:\n- the make and model of each piece\n- a few photos, front and back\n- whether everything works, and any known issues\n\n[How long it usually takes us to reply with an offer.]\n\n{my_name}\nStereoBuyers / Resolution AV',
  },
  {
    id: 'offer',
    title: 'Selling us gear: our offer',
    category: 'selling-to-us',
    subject: 'Our offer for your {item}',
    body: 'Hi {first_name},\n\nThanks for the details on your {item}. [Our offer, and whether it is for pickup, drop-off or shipping.]\n\n[How long the offer is good for.] If it works for you, just reply and we\'ll set up the next step.\n\n{my_name}\nStereoBuyers / Resolution AV',
  },
  {
    id: 'offer-follow-up',
    title: 'Selling us gear: offer follow-up',
    category: 'selling-to-us',
    subject: 'Re: our offer for your {item}',
    body: 'Hi {first_name},\n\nChecking in on the offer we sent for your {item}. [Whether the offer still stands.] Do you have any questions, or would you like to go ahead?\n\n{my_name}\nStereoBuyers / Resolution AV',
  },
  {
    id: 'pickup',
    title: 'Selling us gear: pickup',
    category: 'selling-to-us',
    subject: 'Re: picking up your gear',
    body: 'Hi {first_name},\n\nGreat, let\'s set up a time. [How pickup works and the area we cover.] What days and times work for you?\n\n{my_name}\nStereoBuyers / Resolution AV',
  },
  {
    id: 'shipping',
    title: 'Do you ship?',
    category: 'shipping',
    subject: 'Re: shipping the {item}',
    body: 'Hi {first_name},\n\nThanks for asking. [Where we ship, how we pack, and the cost or how it\'s worked out.]\n\n{my_name}\nResolution AV',
  },
  {
    id: 'got-it',
    title: 'Got your message',
    category: 'general',
    subject: 'Re: your message',
    body: 'Hi {first_name},\n\nThanks for reaching out. We got your message and will get back to you [when].\n\n{my_name}\nResolution AV',
  },
];

/**
 * The starter set with the team's edits over it, then the replies they added. Removed ones are left out.
 * A key with no starter behind it (the `decline-` ones) only marks what the reply is for.
 */
export function mergeReplies(rows: CrmReply[]): SavedReply[] {
  const fromRow = (row: CrmReply): SavedReply => ({
    id: row.starterKey ?? row.id, rowId: row.id, starterKey: row.starterKey ?? undefined, title: row.title, category: row.category, subject: row.subject, body: row.body,
  });
  const edited = new Map(rows.filter((row) => row.starterKey).map((row) => [row.starterKey, row]));
  const starters = STARTER_REPLIES.flatMap((starter) => {
    const row = edited.get(starter.id);
    if (!row) return [{ ...starter, starterKey: starter.id }];
    return row.removed ? [] : [fromRow(row)];
  });
  const builtIn = new Set(STARTER_REPLIES.map((starter) => starter.id));
  return [...starters, ...rows.filter((row) => !row.removed && !(row.starterKey && builtIn.has(row.starterKey))).map(fromRow)];
}

/** Fills {fields}; a missing value leaves a readable blank, so nothing goes out as "{item}". */
export function fillReply(text: string, values: Partial<Record<ReplyField, string | null>>): string {
  const fallback: Record<ReplyField, string> = { first_name: 'there', item: 'item', my_name: '' };
  return text.replace(/\{(first_name|item|my_name)\}/g, (_, field: ReplyField) => values[field]?.trim() || fallback[field]).replace(/\n{3,}/g, '\n\n');
}

export function firstNameOf(name: string | null | undefined): string {
  return splitName(name).firstName.split(/\s+/)[0] ?? '';
}

/** Bracketed notes RAV still has to fill in before sending. */
export function openBlanks(text: string): string[] {
  return [...text.matchAll(/\[([^\]]+)\]/g)].map((match) => match[1]);
}

export function filterReplies(replies: SavedReply[], category: ReplyCategory | 'all', search: string): SavedReply[] {
  const term = search.trim().toLowerCase();
  return replies
    .filter((reply) => category === 'all' || reply.category === category)
    .filter((reply) => !term || `${reply.title} ${reply.body}`.toLowerCase().includes(term));
}

export function mailtoHref(to: string | null, subject: string, body: string): string {
  return `mailto:${to ?? ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export interface ReplyDraft { title: string; category: ReplyCategory; subject: string; body: string }

export type ReplyErrors = Partial<Record<'title' | 'body', string>>;

export function validateReply(draft: ReplyDraft): ReplyErrors {
  const errors: ReplyErrors = {};
  if (!draft.title.trim()) errors.title = 'Give it a short name, e.g. "Do you ship?".';
  if (!draft.body.trim()) errors.body = 'Write the reply.';
  else if (draft.body.length > 4000) errors.body = 'Keep it under 4,000 characters.';
  return errors;
}

import * as cheerio from 'cheerio';
import type { IncomingEmail, MailAddress } from '../../db/crmEmailSync.js';

/** Turns a message from the Gmail API into the shape the CRM saves. Pure: no network and no database. */

interface GmailPart { mimeType?: string; filename?: string; headers?: Array<{ name: string; value: string }>; body?: { attachmentId?: string; size?: number; data?: string }; parts?: GmailPart[] }
export interface GmailMessage { id: string; threadId: string; labelIds?: string[]; snippet?: string; internalDate?: string; payload?: GmailPart }

const MAX_BODY = 100_000;
const ADDRESS = /^[^\s@<>]+@[^\s@<>]+$/;

/** Postgres text can't hold a NUL character. */
const clean = (value: string): string => value.split('\0').join('');
const orNull = (value: string | undefined): string | null => clean(value ?? '').trim() || null;

/** Splits on commas that are outside quotes, so "Lee, Pat" <pat@x.com> stays whole. */
function splitAddresses(value: string): string[] {
  return value.match(/(?:"(?:\\.|[^"\\])*"|[^,"])+/g) ?? [];
}

const NOT_A_FIRST_NAME = /^(inc|llc|ltd|co|corp|jr|sr|ii|iii|iv|md|phd|esq)\.?$/i;

/** Mail programs often write "Lee, Pat". Saved as "Pat Lee", so greetings use the first name. */
function firstNameFirst(name: string): string {
  const [last, first, ...rest] = name.split(',').map((part) => part.trim());
  return last && first && rest.length === 0 && !NOT_A_FIRST_NAME.test(first) ? `${first} ${last}` : name;
}

export function parseAddresses(value: string | undefined): MailAddress[] {
  return splitAddresses(clean(value ?? '')).flatMap((entry) => {
    const match = entry.match(/^(.*)<([^<>]*)>\s*$/);
    const address = (match ? match[2] : entry).trim().toLowerCase();
    if (!ADDRESS.test(address)) return [];
    const name = firstNameFirst((match?.[1] ?? '').trim().replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1').trim());
    return [{ name: name && name.toLowerCase() !== address ? name : null, address }];
  });
}

export function htmlToText(html: string): string {
  const $ = cheerio.load(html);
  $('style, script, head, title').remove();
  $('br').replaceWith('\n');
  $('p, div, tr, li, blockquote, h1, h2, h3, h4, h5, h6').append('\n');
  return $.root().text().replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const allParts = (part: GmailPart | undefined): GmailPart[] => (part ? [part, ...(part.parts ?? []).flatMap(allParts)] : []);
const decode = (part: GmailPart | undefined): string => Buffer.from(part?.body?.data ?? '', 'base64url').toString('utf8');

function readBody(parts: GmailPart[]): string | null {
  const find = (type: string) => parts.find((part) => part.mimeType === type && !part.filename && part.body?.data);
  const plain = decode(find('text/plain')).replace(/\r\n/g, '\n').trim();
  return orNull((plain || htmlToText(decode(find('text/html')))).slice(0, MAX_BODY));
}

/** Null for drafts and chats, and for a message with no date. */
export function readGmailMessage(message: GmailMessage): IncomingEmail | null {
  const labels = message.labelIds ?? [];
  const at = Number(message.internalDate);
  if (labels.includes('DRAFT') || labels.includes('CHAT') || !Number.isFinite(at) || at <= 0) return null;
  const header = (name: string) => message.payload?.headers?.find((item) => item.name.toLowerCase() === name)?.value;
  const parts = allParts(message.payload);
  return {
    externalId: message.id, threadExternalId: message.threadId, subject: orNull(header('subject')), snippet: orNull(cheerio.load(message.snippet ?? '').root().text()),
    from: parseAddresses(header('from'))[0] ?? null, replyTo: parseAddresses(header('reply-to'))[0] ?? null, to: parseAddresses(header('to')), cc: parseAddresses(header('cc')),
    sent: labels.includes('SENT'), unread: labels.includes('UNREAD'), sentAt: new Date(at).toISOString(), body: readBody(parts),
    attachments: parts.filter((part) => part.filename && part.body?.attachmentId)
      .map((part) => ({ id: part.body?.attachmentId ?? '', filename: clean(part.filename ?? ''), sizeBytes: part.body?.size ?? null })),
  };
}

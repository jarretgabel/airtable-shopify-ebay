import { HttpError } from '../../shared/errors.js';
import type { GmailMessage } from './message.js';

/** Reads a mailbox through the Gmail API. Read-only: the sign-in should be granted gmail.readonly and nothing more. */

export interface GmailCredentials { clientId: string; clientSecret: string; /** One per mailbox, by address. */ refreshTokens: Record<string, string> }
export interface GmailReader { listIds(afterSeconds: number): Promise<string[]>; getMessage(id: string): Promise<GmailMessage | null> }

const API = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';
// Gmail leaves spam and trash out by itself.
const SKIP = '-in:chats -in:drafts -category:promotions -category:social -category:forums';
const MAX_PAGES = 40;

export function parseGmailCredentials(raw: string | undefined): GmailCredentials | null {
  if (!raw) return null;
  try {
    const { clientId, clientSecret, refreshTokens } = JSON.parse(raw) as Partial<GmailCredentials>;
    return clientId && clientSecret && refreshTokens && typeof refreshTokens === 'object' ? { clientId, clientSecret, refreshTokens } : null;
  } catch {
    return null;
  }
}

// The answer's own text is left out: it can hold parts of the request.
function failed(what: string, status: number): HttpError {
  return new HttpError(502, `${what} (${status})`, { service: 'gmail', code: 'GMAIL_READ_FAILED', retryable: status === 429 || status >= 500 });
}

export async function openMailbox(credentials: GmailCredentials, address: string, request: typeof fetch = fetch): Promise<GmailReader> {
  const refreshToken = credentials.refreshTokens[address];
  if (!refreshToken) throw new HttpError(500, 'This mailbox has no Google sign-in saved', { service: 'gmail', code: 'GMAIL_NOT_CONFIGURED', retryable: false });
  const signIn = await request('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: credentials.clientId, client_secret: credentials.clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }),
  });
  if (!signIn.ok) throw failed('Google sign-in was refused', signIn.status);
  const headers = { Authorization: `Bearer ${((await signIn.json()) as { access_token: string }).access_token}` };

  return {
    /** Newest first, as Gmail lists them. */
    async listIds(afterSeconds) {
      const ids: string[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const query = new URLSearchParams({ q: `after:${afterSeconds} ${SKIP}`, maxResults: '500', ...(pageToken ? { pageToken } : {}) });
        const response = await request(`${API}?${query}`, { headers });
        if (!response.ok) throw failed('Could not list mail', response.status);
        const body = (await response.json()) as { messages?: Array<{ id: string }>; nextPageToken?: string };
        ids.push(...(body.messages ?? []).map((item) => item.id));
        pageToken = body.nextPageToken;
        if (!pageToken) return ids;
      }
      // Stopping here would skip the oldest mail for good.
      throw new HttpError(500, 'Too much mail to list in one run', { service: 'gmail', code: 'GMAIL_TOO_MUCH_MAIL', retryable: false });
    },
    /** Null when it was deleted after it was listed. */
    async getMessage(id) {
      const response = await request(`${API}/${encodeURIComponent(id)}?format=full`, { headers });
      if (response.status === 404) return null;
      if (!response.ok) throw failed('Could not read a message', response.status);
      return (await response.json()) as GmailMessage;
    },
  };
}

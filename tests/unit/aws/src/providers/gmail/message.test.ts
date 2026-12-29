import assert from 'node:assert/strict';
import test from 'node:test';
import { htmlToText, parseAddresses, readGmailMessage, type GmailMessage } from '../../../../../../aws/src/providers/gmail/message.js';
import { openMailbox, parseGmailCredentials } from '../../../../../../aws/src/providers/gmail/reader.js';

const data = (value: string) => Buffer.from(value, 'utf8').toString('base64url');
const message = (extra: Partial<GmailMessage> = {}): GmailMessage => ({
  id: 'm1', threadId: 't1', labelIds: ['INBOX', 'UNREAD'], snippet: 'It&#39;s a 2270', internalDate: '1766224800000',
  payload: {
    mimeType: 'multipart/mixed',
    headers: [{ name: 'From', value: '"Lee, Pat" <Pat@Example.com>' }, { name: 'TO', value: 'shop@ours.com, Ed <ed@ours.com>' }, { name: 'Subject', value: 'Marantz' }],
    parts: [
      { mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/plain', body: { data: data('Hello\r\nit’s here\0') } }, { mimeType: 'text/html', body: { data: data('<p>No</p>') } }] },
      { mimeType: 'image/jpeg', filename: 'amp.jpg', body: { attachmentId: 'f1', size: 12 } },
    ],
  },
  ...extra,
});

test('reads people, text and attachment names from a Gmail message', () => {
  assert.deepEqual(readGmailMessage(message()), {
    externalId: 'm1', threadExternalId: 't1', subject: 'Marantz', snippet: "It's a 2270", from: { name: 'Pat Lee', address: 'pat@example.com' }, replyTo: null,
    to: [{ name: null, address: 'shop@ours.com' }, { name: 'Ed', address: 'ed@ours.com' }], cc: [], sent: false, unread: true, sentAt: new Date(1766224800000).toISOString(),
    body: 'Hello\nit’s here', attachments: [{ id: 'f1', filename: 'amp.jpg', sizeBytes: 12 }],
  });
});

test('falls back to the HTML, and skips drafts', () => {
  assert.equal(readGmailMessage(message({ payload: { mimeType: 'text/html', body: { data: data('<style>a{}</style><p>Hi&nbsp;Ed</p><p>One<br>Two</p>') } } }))?.body, 'Hi Ed\nOne\nTwo');
  assert.equal(readGmailMessage(message({ payload: undefined }))?.body, null);
  assert.equal(readGmailMessage(message({ labelIds: ['DRAFT'] })), null);
  assert.equal(htmlToText('<script>x</script>'), '');
});

test('ignores entries that are not addresses', () => {
  assert.deepEqual(parseAddresses('undisclosed-recipients:;, pat@example.com <pat@example.com>'), [{ name: null, address: 'pat@example.com' }]);
  assert.deepEqual(parseAddresses(undefined), []);
  assert.deepEqual(parseAddresses('"Acme, Inc." <a@x.com>, "Lee, Pat, MD" <b@x.com>').map((item) => item.name), ['Acme, Inc.', 'Lee, Pat, MD']);
});

test('signs in, lists every page and skips a deleted message', async () => {
  const seen: string[] = [];
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const request = (async (input: string | URL | Request) => {
    const url = String(input);
    seen.push(url);
    if (url.includes('/token')) return answer({ access_token: 'a' });
    if (url.includes('/messages/')) return answer({}, 404);
    return url.includes('pageToken=p2') ? answer({ messages: [{ id: 'm1' }] }) : answer({ messages: [{ id: 'm2' }], nextPageToken: 'p2' });
  }) as typeof fetch;
  const credentials = parseGmailCredentials('{"clientId":"c","clientSecret":"s","refreshTokens":{"shop@ours.com":"r"}}');
  assert.ok(credentials);
  const reader = await openMailbox(credentials, 'shop@ours.com', request);
  assert.deepEqual(await reader.listIds(5), ['m2', 'm1']);
  assert.match(seen[1], /q=after%3A5\+/);
  assert.equal(await reader.getMessage('gone'), null);
  await assert.rejects(openMailbox(credentials, 'other@ours.com', request), /no Google sign-in/);
  await assert.rejects(openMailbox(credentials, 'shop@ours.com', (async () => answer({}, 400)) as typeof fetch), /refused \(400\)/);
  assert.equal(parseGmailCredentials('{"clientId":"c"}'), null);
  assert.equal(parseGmailCredentials('nope'), null);
});

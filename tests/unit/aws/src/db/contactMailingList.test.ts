import assert from 'node:assert/strict';
import test from 'node:test';
import type { ClientBase } from 'pg';
import type { ContactRow } from '../../../../../aws/src/db/normalize.js';
import { planContacts } from '../../../../../aws/src/db/normalizeApply.js';

const request = (email: string, mailingListOptIn = false): ContactRow => ({
  email, phone: '2125550142', zipCode: null, location: null, mailingListOptIn, howDidYouHear: null,
});
const stored = (email: string, onList: boolean) => ({
  id: email, email, alternate_emails: [], phone: '2125550142', zip_code: null, location: null, mailing_list_opt_in: onList, how_did_you_hear: null,
});

/** The rows the sync would write, as [email, on the mailing list]. */
async function changes(contacts: ReturnType<typeof stored>[], requests: ContactRow[]) {
  const client = { query: async () => ({ rows: contacts }) } as unknown as ClientBase;
  const { changed } = await planContacts(client, requests.map((contact, index) => ({ recordId: `rec${index}`, contact })));
  return changed.map((row) => [row[0], row[5]]);
}

test('someone on the mailing list stays on it when a quote request leaves the box unticked', async () => {
  assert.deepEqual(await changes([stored('pat@example.com', true)], [request('pat@example.com')]), []);
});

test('the mark follows them when they write from another address', async () => {
  const requests = [request('pat@example.org'), request('pat@example.org'), request('pat@example.com')];
  assert.deepEqual(await changes([stored('pat@example.com', true)], requests), [['pat@example.org', true]]);
});

test('nobody is added to the list without ticking the box', async () => {
  assert.deepEqual(await changes([stored('pat@example.com', false)], [request('pat@example.com')]), []);
  assert.deepEqual(await changes([], [request('sam@example.com')]), [['sam@example.com', false]]);
  assert.deepEqual(await changes([stored('pat@example.com', false)], [request('pat@example.com', true)]), [['pat@example.com', true]]);
});

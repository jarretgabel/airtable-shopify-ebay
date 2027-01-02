import test from 'node:test';
import assert from 'node:assert/strict';
import { contactEmails, listOlderRequests } from '../../../../../aws/src/db/olderRequests.js';
import type { MediaStore } from '../../../../../aws/src/providers/media/mediaStore.js';

const media = { signedUrl: async (key: string) => `signed:${key}` } as unknown as MediaStore;

function fakeDb(...results: Array<Array<Record<string, unknown>>>) {
  const params: unknown[][] = [];
  return { params, db: { query: async (_sql: string, values: unknown[] = []) => { params.push(values); return { rows: results.shift() ?? [] }; } } };
}

test('older requests are found by every address of the contact, and each file sits with its own item', async () => {
  const { db, params } = fakeDb(
    [{ email: 'Pat@Example.com', alternate_emails: ['pat.work@example.com '] }, { email: null, alternate_emails: null }],
    [{ record_id: 'rec1', airtable_created_at: '2025-03-01T12:00:00Z', fields: { Brand: 'McIntosh', Model: 'MC275', 'Cosmetic Condition': 'Good', 'Brand 2': 'JBL', 'Model 3': 'TD 165' } }],
    [
      { record_id: 'rec1', field_name: 'Picture', filename: 'a.heic', content_type: 'image/heic', key: 'crm/a.view.jpg' },
      { record_id: 'rec1', field_name: 'Pictures 3', filename: 'list.pdf', content_type: 'application/pdf', key: 'crm/list.pdf' },
      { record_id: 'rec1', field_name: 'Pictures 10', filename: 'z.jpg', content_type: 'image/jpeg', key: 'crm/z.jpg' },
    ],
  );
  const requests = await listOlderRequests(db, media, (await contactEmails(db, 'contact'))!);
  assert.deepEqual(params[1], [['pat@example.com', 'pat.work@example.com']]);
  assert.deepEqual(requests[0]?.gear, [
    { name: 'McIntosh MC275', condition: 'Good', notes: null, files: [{ filename: 'a.heic', isPhoto: true, url: 'signed:crm/a.view.jpg' }] },
    { name: 'JBL', condition: null, notes: null, files: [] },
    { name: 'TD 165', condition: null, notes: null, files: [{ filename: 'list.pdf', isPhoto: false, url: 'signed:crm/list.pdf' }] },
    { name: 'Unnamed item', condition: null, notes: null, files: [{ filename: 'z.jpg', isPhoto: true, url: 'signed:crm/z.jpg' }] },
  ]);
  assert.equal(requests[0]?.sentAt, '2025-03-01T12:00:00.000Z');
});

test('a contact with no email matches nothing, and an unknown contact is not found', async () => {
  const noEmail = fakeDb([{ email: ' ', alternate_emails: [] }]);
  const emails = await contactEmails(noEmail.db, 'contact');
  assert.deepEqual(await listOlderRequests(noEmail.db, media, emails!), []);
  assert.equal(noEmail.params.length, 1, 'a blank email must not match requests with a blank email');
  assert.equal(await contactEmails(fakeDb([]).db, 'contact'), null);
});

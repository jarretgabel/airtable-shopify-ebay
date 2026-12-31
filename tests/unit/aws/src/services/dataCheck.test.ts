import test from 'node:test';
import assert from 'node:assert/strict';
import type { JotFormSubmission } from '../../../../../aws/src/providers/jotform/client.js';
import { documentSourceIds, findLostDocuments, findLostPhotos, findMissingFiles, findRequestProblems, jotFormTime, snapshotPhotos, toCheckedItem, type CheckedItem } from '../../../../../aws/src/services/dataCheck.js';
import { buildDataCheckEmail, sendDataCheckEmail } from '../../../../../aws/src/services/dataCheckEmail.js';
import { runDataCheck, type DataCheckDependencies, type DataCheckState } from '../../../../../aws/src/services/dataCheckRun.js';
import { loadSubmissions } from '../../../../../aws/src/services/dataCheckSources.js';

const NOW = Date.parse('2026-12-28T13:00:00Z');
const key = (name: string) => `used-gear-workflow/rec1/photos/${name}.jpg`;
const photo = (name: string, createdAt = `time-${name}`, stage = 'photos') => ({ key: key(name), createdAt, stage });
const item = (names: string[], extra: Partial<CheckedItem> = {}): CheckedItem => ({ recordId: 'rec1', label: '11500 McIntosh MC275', submissionId: '', photos: names.map((name) => photo(name)), ...extra });

const answer = (name: string, value: string | string[]) => ({ name, order: '1', text: name, type: 'control_textbox', answer: value });
function request(id: string, answers: Array<ReturnType<typeof answer>>, extra: Partial<JotFormSubmission> = {}): JotFormSubmission {
  return { id, form_id: 'form', ip: '', created_at: '2026-12-27 09:00:00', status: 'ACTIVE', new: '1', flag: '0', notes: '', answers: Object.fromEntries(answers.map((entry, index) => [String(index), entry])), ...extra };
}
const mc275 = [answer('brand243', 'McIntosh'), answer('model244', 'MC275')];
const PHOTO_URLS = ['a.jpg', 'b.HEIC', 'c.zip'].map((name) => `https://www.jotform.com/uploads/rav/form/1/${name}`);

test('a request with no record is reported, and one with a record is not', () => {
  const [problem, ...rest] = findRequestProblems([request('1', mc275), request('2', mc275)], new Set(['2-slot1']), [], NOW);
  assert.equal(rest.length, 0);
  assert.equal(problem?.id, 'lost-request:1-slot1');
  assert.match(problem?.text ?? '', /McIntosh MC275/);
});

test('requests that are new, deleted, or name no gear are left alone; an empty one is reported', () => {
  const found = findRequestProblems([
    request('new', mc275, { created_at: '2026-12-28 07:45:00' }),
    request('deleted', mc275, { status: 'DELETED' }),
    request('question', [answer('email', 'pat@example.com')]),
    request('empty', []),
  ], new Set(), [], NOW);
  assert.deepEqual(found.map((problem) => problem.id), ['lost-request:empty']);
});

test('fewer photos than the seller sent is reported; files that are not photos do not count', () => {
  const sent = request('1', [...mc275, answer('pictures249', PHOTO_URLS)]);
  const record = (count: number) => item([], { submissionId: '1-slot1', photos: ['a', 'b'].slice(0, count).map((name) => photo(name, name, 'intake')) });
  const known = new Set(['1-slot1']);
  assert.match(findRequestProblems([sent], known, [record(1)], NOW)[0]?.text ?? '', /1 of 2 photos/);
  assert.deepEqual(findRequestProblems([sent], known, [record(2)], NOW), []);
  assert.deepEqual(findRequestProblems([sent], known, [], NOW), [], 'a trashed request is left alone');
});

test('a document that was sent but not saved is reported by name', () => {
  const sent = request('1', [...mc275, answer('pictures249', PHOTO_URLS)]);
  const known = new Set(['1-slot1']);
  const ids = documentSourceIds([sent]);
  assert.equal(ids.length, 1, 'photos are not documents');
  assert.match(findLostDocuments([sent], known, new Set(), NOW)[0]?.text ?? '', /McIntosh MC275.*c\.zip/);
  assert.deepEqual(findLostDocuments([sent], known, new Set(ids), NOW), []);
  assert.deepEqual(findLostDocuments([sent], new Set(), new Set(), NOW), [], 'a missing request is reported on its own');
});

test('every other file type the form takes is a document, not a missing photo', () => {
  const names = ['list.csv', 'list.rtf', 'page.html', 'tape.mp3', 'tape.wma', 'clip.mpg', 'clip.avi', 'clip.flv'];
  const sent = request('1', [...mc275, answer('pictures249', names.map((name) => `https://www.jotform.com/uploads/rav/form/1/${name}`))]);
  const known = new Set(['1-slot1']);
  assert.deepEqual(findRequestProblems([sent], known, [item([], { submissionId: '1-slot1' })], NOW), []);
  assert.equal(findLostDocuments([sent], known, new Set(), NOW).length, names.length);
});

test('JotForm times are read as New York time', () => {
  assert.equal(new Date(jotFormTime('2026-12-28 08:00:00')).toISOString(), '2026-12-28T13:00:00.000Z');
});

test('photos swapped for the same number of other photos are reported', () => {
  const before = snapshotPhotos([item(['a', 'b'])]);
  const [problem] = findLostPhotos(before, [item(['card-1', 'card-2'])], '2026-12-28');
  assert.match(problem?.text ?? '', /2 of 2 earlier photos are gone, 2 there now/);
});

test('losing all photos or at least half is reported; small edits, additions and renames are not', () => {
  const lost = (before: string[], after: CheckedItem) => findLostPhotos(snapshotPhotos([item(before)]), [after], 'd').length;
  assert.equal(lost(['a'], item([])), 1);
  assert.equal(lost(['a', 'b', 'c', 'd', 'e', 'f'], item(['a', 'b', 'c'])), 1);
  assert.equal(lost(['a', 'b', 'c', 'd', 'e', 'f', 'g'], item(['a', 'b', 'c', 'd'])), 0, '3 of 7 is less than half');
  assert.equal(lost(['a', 'b', 'c'], item(['a'])), 0);
  assert.equal(lost(['a'], item(['a', 'b'])), 0);
  assert.equal(lost(['a'], item([], { photos: [photo('new-name', 'time-a')] })), 0, 'renamed');
  assert.equal(lost([], item(['a'])), 0);
});

test('photos without a created time are matched by file only', () => {
  const before = snapshotPhotos([item([], { photos: [photo('a', '')] })]);
  assert.equal(findLostPhotos(before, [item([], { photos: [photo('b', '')] })], 'd').length, 1);
});

test('photo files missing from storage are counted per item', () => {
  const [problem, ...rest] = findMissingFiles([item(['a', 'b']), item(['a'], { recordId: 'rec2' })], new Set([key('a')]));
  assert.equal(rest.length, 0);
  assert.match(problem?.text ?? '', /1 of 2 photo files are missing/);
});

test('rows are read as stored, and an unreadable photo list stops the check', () => {
  const photos = JSON.stringify([{ url: `/api/media/${key('a')}`, createdAt: 't', sourceStage: 'photos' }, { url: 'https://example.com/a.jpg' }]);
  assert.deepEqual(toCheckedItem({ recordId: 'rec1', sku: { text: '11500' }, make: 'McIntosh', model: 'MC275', submissionId: null, photos }), item([], { photos: [photo('a', 't')] }));
  assert.throws(() => toCheckedItem({ recordId: 'rec1', photos: '[{' }), /photo list of rec1/);
});

test('the email groups problems, links items, shortens long lists and mentions older problems', () => {
  const missing = Array.from({ length: 27 }, (_, index) => ({ id: String(index), kind: 'missing-file' as const, text: `Item ${index}`, recordId: `rec${index}` }));
  const { subject, body } = buildDataCheckEmail([...missing, { id: 'x', kind: 'lost-request', text: 'McIntosh MC275' }], 2, 'https://app.example/');
  assert.match(subject, /28 new problems/);
  assert.ok(body.indexOf('McIntosh MC275') < body.indexOf('Item 0'));
  assert.match(body, /- Item 0 https:\/\/app\.example\/listings\/rec0\n/);
  assert.match(body, /- and 2 more/);
  assert.match(body, /2 from earlier emails are still there/);
});

test('sending without an address fails instead of passing quietly', async () => {
  const saved = process.env.SALE_ALERT_EMAIL;
  delete process.env.SALE_ALERT_EMAIL;
  try {
    await assert.rejects(sendDataCheckEmail([], 0), /SALE_ALERT_EMAIL/);
  } finally {
    if (saved !== undefined) process.env.SALE_ALERT_EMAIL = saved;
  }
});

function setup(overrides: Partial<DataCheckDependencies> = {}, state: DataCheckState | null = null) {
  const calls = { emails: [] as Array<{ ids: string[]; open: number }>, state };
  const deps: DataCheckDependencies = {
    loadItems: async () => [item(['a'])],
    loadSubmissions: async () => [],
    findKnownSubmissions: async () => new Set(),
    findSavedDocuments: async () => new Set(),
    listPhotoFiles: async () => new Set([key('a')]),
    readState: async () => calls.state,
    saveState: async (next) => { calls.state = next; },
    sendEmail: async (problems, open) => { calls.emails.push({ ids: problems.map((problem) => problem.id), open }); },
    now: () => NOW,
    ...overrides,
  };
  return { calls, deps };
}

test('a clean run sends no email and remembers the photos', async () => {
  const { calls, deps } = setup();
  const result = await runDataCheck(deps);
  assert.equal(result.firstRun, true);
  assert.deepEqual(calls.emails, []);
  assert.deepEqual(calls.state, { photos: { rec1: [[key('a'), 'time-a']] }, reported: [] });
});

test('a problem is emailed once, then counted as still open when something new turns up', async () => {
  let submissions = [request('1', mc275)];
  const { calls, deps } = setup({ loadSubmissions: async () => submissions });
  await runDataCheck(deps);
  await runDataCheck(deps);
  assert.deepEqual(calls.emails, [{ ids: ['lost-request:1-slot1'], open: 0 }]);
  submissions = [...submissions, request('2', mc275)];
  await runDataCheck(deps);
  assert.deepEqual(calls.emails[1], { ids: ['lost-request:2-slot1'], open: 1 });
});

test('if the email fails the photo list is kept, so the next run reports the loss again', async () => {
  const before: DataCheckState = { photos: { rec1: [[key('a'), 'time-a']] }, reported: [] };
  const { calls, deps } = setup({ loadItems: async () => [item([])], sendEmail: async () => { throw new Error('SES is down'); } }, before);
  await assert.rejects(runDataCheck(deps), /SES is down/);
  assert.equal(calls.state, before);
});

test('an empty database answer is an error, not a clean result', async () => {
  const { deps } = setup({ loadItems: async () => [] }, { photos: {}, reported: [] });
  await assert.rejects(runDataCheck(deps), /No items/);
});

test('recent requests are read page by page, only from forms that send to the app', async () => {
  const pages = [Array.from({ length: 100 }, (_, index) => request(`p${index}`, [])), [request('last', []), request('old', [], { created_at: '2026-12-01 09:00:00' })]];
  const asked: string[] = [];
  const form = (id: string) => ({ id, status: 'ENABLED' }) as never;
  const found = await loadSubmissions(NOW - 7 * 86_400_000, {
    getForms: async () => [form('quotes'), form('other')],
    listFormWebhooks: async (id) => (id === 'quotes' ? [{ id: '1', webhookUrl: 'https://app.example/api/hooks/jotform/submissions/quotes' }] : []),
    getFormSubmissions: async (id, params) => { asked.push(id); return pages[(params?.offset ?? 0) / 100] ?? []; },
  });
  assert.equal(found.length, 101);
  assert.deepEqual(asked, ['quotes', 'quotes']);
  await assert.rejects(loadSubmissions(0, { getForms: async () => [form('other')], listFormWebhooks: async () => [], getFormSubmissions: async () => [] }), /No JotForm form/);
});

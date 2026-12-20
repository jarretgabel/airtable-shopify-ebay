import test from 'node:test';
import assert from 'node:assert/strict';
import { createIssue, getIssueImage, listIssues, removeIssueImage, updateIssue } from '../../../../../aws/src/db/issues.js';
import { getAssistantToolDefinitions, runAssistantTool } from '../../../../../aws/src/providers/ai/assistant/tools.js';
import { resolveAssistantScope } from '../../../../../aws/src/providers/ai/assistant/scope.js';

type Row = Record<string, unknown>;
const issueRow = (extra: Row = {}): Row => ({
  id: 7, kind: 'bug', title: 'Broken', description: '', priority: 'normal', status: 'open', site: 'signal_path', area: null, page_url: null, source: 'app',
  submitted_by_name: 'Sam', submitted_by_email: 'sam@x.com', assigned_to_name: null, assigned_to_email: null,
  resolved_by_name: null, resolved_by_email: null, resolved_at: null, resolution_note: null, created_at: new Date(), updated_at: new Date(), ...extra,
});

function fakeDb(row: Row) {
  const calls: Array<{ text: string; values?: unknown[] }> = [];
  return {
    calls,
    query: async (text: string, values?: unknown[]) => {
      calls.push({ text, values });
      return { rows: /^\s*SELECT \* FROM issues WHERE id/.test(text) ? [row] : [] };
    },
  };
}

const me = { name: 'Dev', email: 'dev@x.com' };

test('resolving an issue records who resolved it and logs the status change', async () => {
  const db = fakeDb(issueRow());
  await updateIssue(db, 7, { status: 'resolved' }, me);
  const update = db.calls.find((call) => call.text.startsWith('UPDATE issues'));
  assert.ok(update);
  assert.match(update.text, /resolved_by_name = \$\d/);
  assert.match(update.text, /resolved_at = now\(\)/);
  assert.ok(update.values?.includes('Dev') && update.values?.includes('dev@x.com'));
  const event = db.calls.find((call) => call.text.startsWith('INSERT INTO issue_events'));
  assert.deepEqual(event?.values, [7, 'Dev', 'dev@x.com', 'status', 'open', 'resolved']);
});

test('reopening clears the resolver and an unchanged update writes nothing', async () => {
  const resolved = issueRow({ status: 'resolved', resolved_by_name: 'Dev', resolved_by_email: 'dev@x.com', resolved_at: new Date() });
  const reopen = fakeDb(resolved);
  await updateIssue(reopen, 7, { status: 'open' }, me);
  assert.match(reopen.calls.find((call) => call.text.startsWith('UPDATE issues'))?.text ?? '', /resolved_by_name = NULL/);

  const noop = fakeDb(issueRow());
  await updateIssue(noop, 7, { status: 'open', priority: 'normal' }, me);
  assert.equal(noop.calls.some((call) => call.text.startsWith('UPDATE issues')), false);
});

test('updateIssue returns null for a missing issue', async () => {
  assert.equal(await updateIssue({ query: async () => ({ rows: [] }) }, 99, { status: 'closed' }, me), null);
});

test('search escapes LIKE wildcards and matches an issue number', async () => {
  const db = fakeDb(issueRow());
  await listIssues(db, { search: '#12 100%' });
  const query = db.calls[0];
  assert.match(query.text, /ILIKE \$1/);
  assert.equal(query.values?.[0], '%12 100\\%%');
  assert.equal(query.values?.[1], '12 100%');
});

test('issue tools are only offered to roles with the Issues page', () => {
  const names = (pages: string[]) => getAssistantToolDefinitions(resolveAssistantScope({ role: 'tester', allowedPages: pages })).map((tool) => tool.name);
  assert.ok(names(['issues']).includes('create_issue'));
  assert.equal(names(['dashboard']).includes('create_issue'), false);
});

test('issue tools refuse users without the Issues page', async () => {
  const scope = resolveAssistantScope({ role: 'tester', allowedPages: ['testing'], name: 'T', email: 't@x.com' });
  const result = await runAssistantTool(scope, 'create_issue', { kind: 'bug', title: 'x' });
  assert.deepEqual(result, { error: 'You do not have access to the Issues tracker.' });
});

test('createIssue stores the site and maps it back', async () => {
  const calls: Array<{ text: string; values?: unknown[] }> = [];
  const db = { query: async (text: string, values?: unknown[]) => { calls.push({ text, values }); return { rows: text.startsWith('INSERT INTO issues') ? [issueRow({ site: 'rav' })] : [] }; } };
  const issue = await createIssue(db, { kind: 'bug', title: 'Broken', description: '', priority: 'normal', site: 'rav' }, me);
  assert.equal(issue.site, 'rav');
  assert.match(calls[0].text, /\(kind, title, description, priority, site,/);
  assert.equal(calls[0].values?.[4], 'rav');
});

test('changing the site updates it and logs the change like priority', async () => {
  const db = fakeDb(issueRow());
  await updateIssue(db, 7, { site: 'stereo_buyers' }, me);
  const update = db.calls.find((call) => call.text.startsWith('UPDATE issues'));
  assert.match(update?.text ?? '', /site = \$1/);
  assert.equal(update?.values?.[0], 'stereo_buyers');
  const event = db.calls.find((call) => call.text.startsWith('INSERT INTO issue_events'));
  assert.deepEqual(event?.values, [7, 'Dev', 'dev@x.com', 'site', 'signal_path', 'stereo_buyers']);

  const same = fakeDb(issueRow());
  await updateIssue(same, 7, { site: 'signal_path' }, me);
  assert.equal(same.calls.some((call) => call.text.startsWith('UPDATE issues')), false);
});

test('listIssues filters by site', async () => {
  const db = fakeDb(issueRow());
  await listIssues(db, { site: 'stereo_buyers' });
  assert.match(db.calls[0].text, /WHERE site = \$1/);
  assert.equal(db.calls[0].values?.[0], 'stereo_buyers');
});

test('the assistant asks for a site instead of filing an issue without one', async () => {
  process.env.DATABASE_URL ??= 'postgres://test@localhost:5432/unused';
  const scope = resolveAssistantScope({ role: 'tester', allowedPages: ['issues'], name: 'T', email: 't@x.com' });
  const result = await runAssistantTool(scope, 'create_issue', { kind: 'bug', title: 'x' }) as { error?: string };
  assert.match(result.error ?? '', /Which site/);
  const tool = getAssistantToolDefinitions(scope).find((definition) => definition.name === 'create_issue');
  assert.ok((tool?.input_schema as { required?: string[] }).required?.includes('site'));
});

test('removing a screenshot deletes only that issue\'s row and logs it in the history', async () => {
  const calls: Array<{ text: string; values?: unknown[] }> = [];
  const db = { query: async (text: string, values?: unknown[]) => { calls.push({ text, values }); return { rows: text.startsWith('DELETE FROM issue_images') ? [{ filename: 'grid.png' }] : [] }; } };
  assert.equal(await removeIssueImage(db, 7, 3, me), true);
  assert.match(calls[0].text, /DELETE FROM issue_images WHERE id = \$1 AND issue_id = \$2/);
  assert.deepEqual(calls[0].values, [3, 7]);
  const event = calls.find((call) => call.text.startsWith('INSERT INTO issue_events'));
  assert.deepEqual(event?.values, [7, 'Dev', 'dev@x.com', 'screenshot removed', 'grid.png', null]);
});

test('removing a screenshot that is already gone writes no history', async () => {
  const calls: string[] = [];
  const db = { query: async (text: string) => { calls.push(text); return { rows: [] }; } };
  assert.equal(await removeIssueImage(db, 7, 3, me), false);
  assert.equal(calls.length, 1);
});

test('getIssueImage maps the uploader', async () => {
  const db = { query: async () => ({ rows: [{ id: 3, storage_key: 'issues/7/a.png', filename: 'a.png', content_type: 'image/png', size_bytes: 10, uploaded_by_name: 'Sam', uploaded_by_email: 'sam@x.com', created_at: new Date('2026-12-01T00:00:00Z') }] }) };
  const image = await getIssueImage(db, 7, 3);
  assert.equal(image?.key, 'issues/7/a.png');
  assert.deepEqual(image?.uploadedBy, { name: 'Sam', email: 'sam@x.com' });
});

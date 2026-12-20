import test from 'node:test';
import assert from 'node:assert/strict';
import { proposeIssueUpdate } from '../../../../../../../aws/src/providers/ai/assistant/issueUpdate.js';
import type { Queryable } from '../../../../../../../aws/src/db/sellersSummary.js';

function fakeDb(issue: Record<string, unknown> | null): Queryable {
  return {
    query: async (sql: string) => ({
      rows: sql.includes('FROM issues WHERE') && issue
        ? [{ id: 7, kind: 'bug', title: 'Photos page freezes', priority: 'normal', status: 'open', site: 'rav', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', ...issue }]
        : [],
    }),
  } as unknown as Queryable;
}

test('proposes a status and priority change without saving anything', async () => {
  const writes: string[] = [];
  const db = fakeDb({});
  const tracking = { query: async (sql: string, params?: unknown[]) => { if (!sql.trim().startsWith('SELECT')) writes.push(sql); return db.query(sql, params); } } as unknown as Queryable;
  const proposal = await proposeIssueUpdate(tracking, { issue_id: 7, status: 'in_progress', priority: 'high' });
  assert.deepEqual(proposal, { issueId: 7, issueTitle: 'Photos page freezes', status: { from: 'open', to: 'in_progress' }, priority: { from: 'normal', to: 'high' } });
  assert.deepEqual(writes, []);
});

test('leaves out a field that would not change, and refuses when nothing changes', async () => {
  assert.deepEqual(await proposeIssueUpdate(fakeDb({}), { issue_id: 7, status: 'open', priority: 'urgent' }), { issueId: 7, issueTitle: 'Photos page freezes', priority: { from: 'normal', to: 'urgent' } });
  assert.match(String((await proposeIssueUpdate(fakeDb({}), { issue_id: 7, status: 'open' }) as { error: string }).error), /already Open/);
});

test('needs a resolution note to resolve or mark won\'t fix, not to close', async () => {
  assert.match(String((await proposeIssueUpdate(fakeDb({}), { issue_id: 7, status: 'resolved' }) as { error: string }).error), /needs a resolution note/);
  assert.match(String((await proposeIssueUpdate(fakeDb({}), { issue_id: 7, status: 'wont_fix', resolution_note: '  ' }) as { error: string }).error), /needs a resolution note/);
  assert.deepEqual(await proposeIssueUpdate(fakeDb({}), { issue_id: 7, status: 'resolved', resolution_note: ' Fixed the image loader. ' }), { issueId: 7, issueTitle: 'Photos page freezes', status: { from: 'open', to: 'resolved' }, resolutionNote: 'Fixed the image loader.' });
  assert.deepEqual(await proposeIssueUpdate(fakeDb({}), { issue_id: 7, status: 'closed' }), { issueId: 7, issueTitle: 'Photos page freezes', status: { from: 'open', to: 'closed' } });
});

test('reuses an existing resolution note when resolving', async () => {
  const proposal = await proposeIssueUpdate(fakeDb({ status: 'blocked', resolution_note: 'Shopify fixed it on their side.' }), { issue_id: 7, status: 'resolved' });
  assert.deepEqual(proposal, { issueId: 7, issueTitle: 'Photos page freezes', status: { from: 'blocked', to: 'resolved' }, resolutionNote: 'Shopify fixed it on their side.' });
});

test('refuses a resolution note without a done status', async () => {
  assert.match(String((await proposeIssueUpdate(fakeDb({}), { issue_id: 7, priority: 'low', resolution_note: 'x' }) as { error: string }).error), /only goes with/);
});

test('rejects bad input and missing issues', async () => {
  assert.deepEqual(await proposeIssueUpdate(fakeDb({}), { issue_id: 'x', status: 'open' }), { error: 'Invalid issue id.' });
  assert.match(String((await proposeIssueUpdate(fakeDb({}), { issue_id: 7, status: 'done' }) as { error: string }).error), /Unknown status/);
  assert.match(String((await proposeIssueUpdate(fakeDb({}), { issue_id: 7, priority: 'p1' }) as { error: string }).error), /Unknown priority/);
  assert.deepEqual(await proposeIssueUpdate(fakeDb({}), { issue_id: 7 }), { error: 'Say which status or priority to change to.' });
  assert.deepEqual(await proposeIssueUpdate(fakeDb(null), { issue_id: 7, status: 'blocked' }), { error: 'Issue not found.' });
  assert.deepEqual(await proposeIssueUpdate(fakeDb({}), { issue_id: 7, status: 'assigned', assigned_to: 'Adam' }).then((r) => 'error' in r), true);
});

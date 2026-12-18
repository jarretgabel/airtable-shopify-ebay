import test from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { createPostgresListingStore } from '../../../../../aws/src/store/postgresListingStore.js';
import {
  wantsWorkflowStatusReadFields,
  withWorkflowStatusReadFields,
} from '../../../../../aws/src/store/workflowStatusReadFields.js';

const AT = new Date('2026-12-18T15:00:00.000Z');

test('derived fields are read only when every field or one of them is asked for', () => {
  assert.equal(wantsWorkflowStatusReadFields(undefined), true);
  assert.equal(wantsWorkflowStatusReadFields([]), true);
  assert.equal(wantsWorkflowStatusReadFields(['SKU', 'Workflow Status Changed At']), true);
  assert.equal(wantsWorkflowStatusReadFields(['SKU', 'Workflow Status']), false);
});

test('derived fields follow the projection and are skipped without a matching event', () => {
  const row = { status_changed_at: AT, status_changed_by: 'Sam' };
  assert.deepEqual(withWorkflowStatusReadFields({ SKU: '1' }, row, undefined), {
    SKU: '1', 'Workflow Status Changed At': AT.toISOString(), 'Workflow Status Changed By': 'Sam',
  });
  assert.deepEqual(withWorkflowStatusReadFields({ SKU: '1' }, row, ['SKU', 'Workflow Status Changed At']), {
    SKU: '1', 'Workflow Status Changed At': AT.toISOString(),
  });
  assert.deepEqual(withWorkflowStatusReadFields({ SKU: '1' }, { status_changed_at: null, status_changed_by: null }, undefined), { SKU: '1' });
});

function fakeStore(rows: Array<Record<string, unknown>>) {
  const sql: string[] = [];
  const pool = { query: async (text: string) => { sql.push(text); return { rows }; } } as unknown as Pool;
  const store = createPostgresListingStore({ pool, resolveTable: () => ({ baseId: 'app1', tableId: 'tbl1' }) });
  return { store, sql };
}

test('record reads join the latest status event and add the derived fields', async () => {
  const { store, sql } = fakeStore([{
    record_id: 'rec1', fields: { 'Workflow Status': 'Testing In Progress' }, airtable_created_at: AT, synced_at: AT,
    status_changed_at: AT, status_changed_by: 'Sam',
  }]);
  const [record] = await store.getRecords('used-gear-workflow');
  assert.match(sql[0], /LEFT JOIN LATERAL/);
  assert.match(sql[0], /IS NOT DISTINCT FROM records\.workflow_status/);
  assert.equal(record.fields['Workflow Status Changed At'], AT.toISOString());
  assert.equal(record.fields['Workflow Status Changed By'], 'Sam');

  const single = await store.getRecord('used-gear-workflow', 'rec1');
  assert.match(sql[1], /LEFT JOIN LATERAL/);
  assert.equal(single.fields['Workflow Status Changed By'], 'Sam');
});

test('projected reads that do not ask for the derived fields skip the join', async () => {
  const { store, sql } = fakeStore([]);
  await store.getRecords('used-gear-workflow', { fields: ['SKU'] });
  assert.doesNotMatch(sql[0], /workflow_status_events/);
});

test('reads still work before the events table exists (migration 0026 not applied)', async () => {
  const sql: string[] = [];
  const pool = {
    query: async (text: string) => {
      sql.push(text);
      if (text.includes('workflow_status_events')) throw Object.assign(new Error('relation does not exist'), { code: '42P01' });
      return { rows: [{ record_id: 'rec1', fields: { SKU: '1' }, airtable_created_at: AT, synced_at: AT }] };
    },
  } as unknown as Pool;
  const store = createPostgresListingStore({ pool, resolveTable: () => ({ baseId: 'app1', tableId: 'tbl1' }) });
  const record = await store.getRecord('used-gear-workflow', 'rec1');
  assert.deepEqual(record.fields, { SKU: '1' });
  assert.equal(sql.length, 2);
  assert.doesNotMatch(sql[1], /workflow_status_events/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import {
  buildStageCompletePatch,
  findTestingCompleteBlocker,
  planWorkflowStatusChange,
  readWorkflowStatus,
  recordWorkflowStatusChange,
} from '../../../../../aws/src/db/workflowStatusEvents.js';
import { createPostgresFirstListingStore } from '../../../../../aws/src/store/postgresFirstListingStore.js';
import type { ListingStore } from '../../../../../aws/src/store/listingStore.js';

const AT = '2026-12-18T15:00:00.000Z';
const sam = { name: 'Sam', email: 'sam@x.com' };

test('reads Workflow Status from a string or a select object', () => {
  assert.equal(readWorkflowStatus({ 'Workflow Status': ' Testing In Progress ' }), 'Testing In Progress');
  assert.equal(readWorkflowStatus({ 'Workflow Status': { name: 'Shipped' } }), 'Shipped');
  assert.equal(readWorkflowStatus({ 'Workflow Status': '' }), null);
  assert.equal(readWorkflowStatus({}), null);
});

test('a forward move out of a stage stamps that stage complete', () => {
  assert.deepEqual(buildStageCompletePatch('Testing In Progress', 'Photography In Progress', sam, {}, AT), {
    'Testing Signed At': AT, 'Testing Signed By': 'Sam',
  });
  // Skipping stages still completes only the stage being left.
  assert.deepEqual(buildStageCompletePatch('Testing In Progress', 'Awaiting Pre-Listing Review', sam, {}, AT), {
    'Testing Signed At': AT, 'Testing Signed By': 'Sam',
  });
  assert.deepEqual(buildStageCompletePatch('Accepted - Arrived, Awaiting SKU', 'Testing In Progress', sam, {}, AT), {
    'Processing Signed At': AT, 'Processing Signed By': 'Sam',
  });
  assert.deepEqual(buildStageCompletePatch('Awaiting Pre-Listing Review', 'Approved for Publish', sam, {}, AT), {
    'Pre-Listing Reviewed At': AT, 'Pre-Listing Reviewed By': 'Sam',
  });
});

test('backward, sideways, off-path and system moves stamp nothing', () => {
  assert.deepEqual(buildStageCompletePatch('Photography In Progress', 'Testing In Progress', sam, {}, AT), {});
  assert.deepEqual(buildStageCompletePatch('Accepted - Awaiting Arrival', 'Accepted - Arrived, Awaiting SKU', sam, {}, AT), {});
  assert.deepEqual(buildStageCompletePatch('Testing In Progress', 'Unqualified', sam, {}, AT), {});
  assert.deepEqual(buildStageCompletePatch('Testing In Progress', null, sam, {}, AT), {});
  assert.deepEqual(buildStageCompletePatch('Testing In Progress', 'Photography In Progress', undefined, {}, AT), {});
  assert.deepEqual(buildStageCompletePatch('Approved for Publish', 'Listed, Shopify', sam, {}, AT), {});
});

test('fields the caller already set are kept', () => {
  const patch = { 'Testing Signed At': '2026-12-01T00:00:00.000Z' };
  assert.deepEqual(buildStageCompletePatch('Testing In Progress', 'Photography In Progress', sam, patch, AT), { 'Testing Signed By': 'Sam' });
});

test('the plan drops stamp fields the table does not have and keeps the status when the patch omits it', () => {
  const known = new Set(['Workflow Status', 'Testing Signed At']);
  const plan = planWorkflowStatusChange({ 'Workflow Status': 'Testing In Progress' }, { 'Workflow Status': 'Photography In Progress' }, known, sam, AT);
  assert.deepEqual(plan, { stamp: { 'Testing Signed At': AT }, from: 'Testing In Progress', to: 'Photography In Progress' });
  const untouched = planWorkflowStatusChange({ 'Workflow Status': 'Testing In Progress' }, { Notes: 'x' }, known, sam, AT);
  assert.deepEqual(untouched, { stamp: {}, from: 'Testing In Progress', to: 'Testing In Progress' });
});

test('an event is written only when the status changed', async () => {
  const calls: unknown[][] = [];
  const db = { query: async (_text: string, values?: unknown[]) => { calls.push(values ?? []); return { rows: [] }; } };
  const base = { baseId: 'app1', tableId: 'tbl1', recordId: 'rec1', at: AT };
  assert.equal(await recordWorkflowStatusChange(db, { ...base, from: 'Shipped', to: 'Shipped' }), false);
  assert.equal(await recordWorkflowStatusChange(db, { ...base, from: null, to: 'Pending Review', actor: sam }), true);
  assert.deepEqual(calls, [['app1', 'tbl1', 'rec1', null, 'Pending Review', AT, 'Sam', 'sam@x.com']]);
});

/** Fake pool: one workflow record, every statement captured. */
function fakeStore(fields: Record<string, unknown>) {
  const statements: Array<{ text: string; values: unknown[] }> = [];
  const known = ['Workflow Status', 'Notes', 'Testing Signed At', 'Testing Signed By'].map((name) => ({ name, type: 'singleLineText', options: null }));
  const client = {
    query: async (text: string, values: unknown[] = []) => {
      statements.push({ text, values });
      if (text.startsWith('SELECT fields')) return { rows: [{ fields, airtable_created_at: new Date(AT), synced_at: new Date(AT) }] };
      if (text.startsWith('UPDATE records')) return { rows: [{ fields: JSON.parse(String(values[3])), airtable_created_at: new Date(AT), synced_at: new Date(AT) }] };
      return { rows: [] };
    },
    release: () => undefined,
  };
  const pool = { query: async () => ({ rows: known }), connect: async () => client } as unknown as Pool;
  const store = createPostgresFirstListingStore({
    pool, resolveTable: () => ({ baseId: 'app1', tableId: 'tbl1' }), airtableWriter: {} as ListingStore, reader: {} as ListingStore,
  });
  const events = () => statements.filter((s) => s.text.includes('INSERT INTO workflow_status_events')).map((s) => s.values.slice(3, 5).concat(s.values[6]));
  return { store, statements, events };
}

test('store: a status change saves the stage-complete stamp and logs one event in the same transaction', async () => {
  const { store, statements, events } = fakeStore({ 'Workflow Status': 'Testing In Progress', 'Audiogon Rating': ['8/10'] });
  const record = await store.updateRecord('used-gear-workflow', 'rec1', { 'Workflow Status': 'Photography In Progress' }, { actor: sam });
  assert.equal(record.fields['Workflow Status'], 'Photography In Progress');
  assert.equal(record.fields['Testing Signed By'], 'Sam');
  assert.equal(typeof record.fields['Testing Signed At'], 'string');
  assert.deepEqual(events(), [['Testing In Progress', 'Photography In Progress', 'Sam']]);
  const order = statements.map((s) => s.text.trim().split(/\s+/).slice(0, 3).join(' '));
  assert.ok(order.indexOf('COMMIT') > order.findIndex((t) => t.includes('workflow_status_events')));
});

test('store: a save that does not change the status logs no event', async () => {
  const { store, events } = fakeStore({ 'Workflow Status': 'Testing In Progress' });
  await store.updateRecord('used-gear-workflow', 'rec1', { Notes: 'checked' }, { actor: sam });
  await store.updateRecord('used-gear-workflow', 'rec1', { 'Workflow Status': 'Testing In Progress' }, { actor: sam });
  assert.deepEqual(events(), []);
});

test('finishing Testing needs our Audiogon Rating, saved or in the same write', () => {
  const testing = { 'Workflow Status': 'Testing In Progress' };
  const toPhotos = { 'Workflow Status': 'Photography In Progress' };
  const message = 'Set Our Audiogon Rating before finishing Testing.';
  assert.equal(findTestingCompleteBlocker(testing, toPhotos, sam), message);
  assert.equal(findTestingCompleteBlocker({ ...testing, 'Audiogon Rating': [] }, { 'Workflow Status': 'Awaiting Pre-Listing Review' }, sam), message);
  assert.equal(findTestingCompleteBlocker({ ...testing, 'Audiogon Rating': ['8/10'] }, toPhotos, sam), null);
  assert.equal(findTestingCompleteBlocker(testing, { ...toPhotos, 'Audiogon Rating': ['7/10'] }, sam), null);
  assert.equal(findTestingCompleteBlocker({ ...testing, 'Audiogon Rating': ['8/10'] }, { ...toPhotos, 'Audiogon Rating': null }, sam), message);
  // Not finishing Testing: backward, off the path, no status change, or a system write.
  assert.equal(findTestingCompleteBlocker(testing, { 'Workflow Status': 'Accepted - Arrived, Awaiting SKU' }, sam), null);
  assert.equal(findTestingCompleteBlocker(testing, { 'Workflow Status': 'Unqualified' }, sam), null);
  assert.equal(findTestingCompleteBlocker(testing, { Notes: 'x' }, sam), null);
  assert.equal(findTestingCompleteBlocker(testing, toPhotos, undefined), null);
  assert.equal(findTestingCompleteBlocker({ 'Workflow Status': 'Accepted - Arrived, Awaiting SKU' }, toPhotos, sam), null);
});

test('store: refuses to move an item out of Testing without our Audiogon Rating, and writes nothing', async () => {
  const { store, statements, events } = fakeStore({ 'Workflow Status': 'Testing In Progress' });
  await assert.rejects(
    store.updateRecord('used-gear-workflow', 'rec1', { 'Workflow Status': 'Photography In Progress' }, { actor: sam }),
    (error: Error & { statusCode?: number }) => error.message === 'Set Our Audiogon Rating before finishing Testing.' && error.statusCode === 400,
  );
  assert.equal(statements.some((s) => s.text.startsWith('UPDATE records')), false);
  assert.deepEqual(events(), []);
});

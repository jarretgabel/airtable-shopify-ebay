import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pg from 'pg';
import { planTableCopy, saveTableCopy, type AirtableRow } from './airtableCopy.js';

const table = { id: 'tbl1', name: 'Tubes' };
const row = (id: string, fields: Record<string, unknown>): AirtableRow => ({ id, createdTime: '2026-01-02T03:04:05.000Z', fields });

// Uses a temporary table that only this connection can see.
test('copies, repeated SKUs included, then refreshes on a rerun and drops only what the app has gained', { skip: !process.env.POSTGRES_TEST_URL }, async () => {
  const client = new pg.Client({ connectionString: process.env.POSTGRES_TEST_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const migration = readFileSync(new URL('../../db/migrations/0045_airtable_copy.sql', import.meta.url), 'utf8');
    await client.query(migration.replace('CREATE TABLE IF NOT EXISTS', 'CREATE TEMP TABLE'));
    const first = Array.from({ length: 450 }, (_, index) => row(`rec${index}`, { SKU: { text: '1' }, Note: `it's "${index}" – ünï\n` }));
    await saveTableCopy(client, 'app1', await planTableCopy(client, 'app1', table, first));
    assert.equal((await planTableCopy(client, 'app1', table, first)).same, 450);

    await saveTableCopy(client, 'app1', await planTableCopy(client, 'app1', table, [row('rec0', { Note: 'edited' }), ...first.slice(2)]));
    const { rows } = await client.query(`SELECT record_id, fields, gone_at IS NOT NULL AS gone, airtable_created_at FROM airtable_copy WHERE record_id IN ('rec0', 'rec1') ORDER BY 1`);
    assert.deepEqual(rows.map((r) => [r.record_id, r.fields.Note, r.gone]), [['rec0', 'edited', false], ['rec1', 'it\'s "1" – ünï\n', true]]);
    assert.equal(rows[0].airtable_created_at.toISOString(), '2026-01-02T03:04:05.000Z');
    assert.equal((await client.query('SELECT count(*)::int AS n FROM airtable_copy')).rows[0].n, 450);

    await saveTableCopy(client, 'app1', await planTableCopy(client, 'app1', table, first.slice(2), ({ id }) => id === 'rec5'));
    const left = await client.query(`SELECT count(*)::int AS n, count(*) FILTER (WHERE record_id = 'rec5')::int AS dropped FROM airtable_copy`);
    assert.deepEqual(left.rows[0], { n: 449, dropped: 0 });
  } finally {
    await client.end();
  }
});

import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { runLeadValues } from '../handlers/crm/triageLeads.js';
import type { ItemValue, ValueItem } from '../providers/ai/leadValue.js';
import { HttpError } from '../shared/errors.js';
import { listLeadValues, listPastSales, saveValueFeedback, valueLevel } from './crmLeadValues.js';
import { applyMigrations, loadMigrations } from './migrator.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const priced = (likely: number, confidence: ItemValue['confidence'] = 'medium'): ItemValue => ({ low: likely - 50, likely, high: likely + 50, confidence, explanation: `About ${likely}`, usage: { input: 1, output: 1 } });

test('a low total with something left out gets no color', () => {
  assert.deepEqual([valueLevel(2000, 0), valueLevel(1999, 2), valueLevel(1000, 0), valueLevel(999, 0), valueLevel(999, 1), valueLevel(null, 1)], ['high', 'medium', 'medium', 'low', null, null]);
});

if (url) {
  describe('CRM lead values (scratch Postgres)', () => {
    const schema = `crm_values_test_${process.pid}`;
    let client: pg.Client;
    const add = (id: string, fields: Record<string, unknown>) => client.query(
      `INSERT INTO records (base_id, table_id, record_id, fields, source_created_at) VALUES ('b', 't', $1, $2::jsonb, now())`, [id, JSON.stringify(fields)],
    );
    const request = (id: string, fields: Record<string, unknown>) => add(id, { 'Workflow Status': 'Pending Review', 'Workflow Source': 'JotForm', Make: 'McIntosh', ...fields });
    const patch = (id: string, fields: Record<string, unknown>) => client.query(`UPDATE records SET fields = fields || $2::jsonb WHERE record_id = $1`, [id, JSON.stringify(fields)]);
    const recordsHash = async () => (await client.query(`SELECT md5(string_agg(record_id || fields::text, '' ORDER BY record_id)) AS h FROM records`)).rows[0].h;
    const byModel = (prices: Record<string, ItemValue>) => async (item: ValueItem) => prices[item.model ?? ''];
    const valueOf = async (key: string) => (await listLeadValues(client, key))[0];

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
      await request('a1', { 'Pick Up ID': '1', Model: 'MC275' });
      await request('a2', { 'Pick Up ID': '1', Model: 'C22', 'Workflow Source': 'SB form' });
      await request('b1', { Model: 'mystery' });
      await request('n1', { Make: '', Model: '' });
      await request('c1', { 'Workflow Status': 'Unqualified', Model: 'MR78' });
      await add('s1', { Make: 'McIntosh', Model: 'MC275', 'Component Type': '["Amplifier", "Tube"]', 'Sale Price': 3000, 'Arrival Date': '2025-01-01' });
      await add('s2', { Make: 'McIntosh', Model: 'MC240', 'Sale Price': '2500.50', 'Arrival Date': '2026-01-01' });
      await add('s3', { Make: 'McIntosh', Model: 'knob', 'Sale Price': 5 });
    });
    after(async () => {
      await client.query(`DROP SCHEMA ${schema} CASCADE`);
      await client.end();
    });

    test('reads our sales newest first, without token prices', async () => {
      assert.deepEqual(await listPastSales(client), [
        { make: 'McIntosh', model: 'MC240', type: null, price: 2500.5 }, { make: 'McIntosh', model: 'MC275', type: 'Amplifier, Tube', price: 3000 },
      ]);
    });

    test('prices each open item once, adds a request up, and changes nothing else', async () => {
      const before = await recordsHash();
      const run = await runLeadValues(client, byModel({ MC275: priced(3000), C22: priced(900), mystery: priced(80, 'low') }));
      assert.deepEqual([run.waiting, run.checked], [3, 3]);
      const lead = await valueOf('1');
      assert.deepEqual([lead.low, lead.likely, lead.high, lead.level, lead.unpriced, lead.items.length, lead.feedback], [3800, 3900, 4000, 'high', 0, 2, null]);
      const unsure = await valueOf('b1');
      assert.deepEqual([unsure.likely, unsure.level, unsure.unpriced, unsure.items[0]], [null, null, 1, { title: 'McIntosh mystery', low: null, high: null, explanation: 'About 80' }]);
      assert.deepEqual((await listLeadValues(client)).map((row) => row.submissionKey).sort(), ['1', 'b1']);
      assert.equal((await runLeadValues(client, async () => { throw new Error('should not be asked'); })).waiting, 0);
      assert.equal(await recordsHash(), before);
      assert.equal((await client.query('SELECT count(*)::int AS n FROM crm_leads')).rows[0].n, 0);
    });

    test('the team’s figure wins, survives a new Pick Up ID and a new estimate, and can be taken back', async () => {
      assert.equal(await saveValueFeedback(client, 'nope', { rating: 'up', value: null }, 'ed@x.com'), null);
      assert.equal((await saveValueFeedback(client, '1', { rating: 'up', value: null }, 'ed@x.com'))?.level, 'high');
      const corrected = await saveValueFeedback(client, '1', { rating: 'down', value: 250 }, 'ed@x.com');
      assert.deepEqual([corrected?.level, corrected?.likely, corrected?.feedback], ['low', 3900, { rating: 'down', value: 250 }]);
      assert.deepEqual((await client.query('SELECT shown_likely, given_by FROM crm_lead_value_feedback')).rows, [{ shown_likely: 3900, given_by: 'ed@x.com' }]);
      await patch('a1', { 'Pick Up ID': '2', 'Customer Functional Notes': 'One channel dead' });
      await patch('a2', { 'Pick Up ID': '2' });
      assert.equal((await runLeadValues(client, async () => priced(1500))).checked, 1);
      assert.deepEqual([(await valueOf('2')).likely, (await valueOf('2')).feedback?.value], [2400, 250]);
      assert.deepEqual([(await saveValueFeedback(client, '2', null, 'ed@x.com'))?.feedback, (await valueOf('2')).level], [null, 'high']);
    });

    test('an unusable answer is tried three times at most, and shows as not priced', async () => {
      await request('d1', { Model: 'odd' });
      const bad = async () => { throw new HttpError(502, 'no usable answer', { service: 'ai', code: 'AI_INVALID_RESPONSE' }); };
      for (const waiting of [1, 1, 1, 0]) assert.equal((await runLeadValues(client, bad)).waiting, waiting);
      assert.deepEqual([(await valueOf('d1')).likely, (await valueOf('d1')).unpriced], [null, 1]);
    });
  });
}

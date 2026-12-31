import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { runLeadTriage } from '../handlers/crm/triageLeads.js';
import type { TriageLead, TriageVerdict } from '../providers/ai/leadTriage.js';
import { HttpError } from '../shared/errors.js';
import { fieldText, listLeadTriage, listTriageCandidates, saveTriageFeedback } from './crmLeadTriage.js';
import { ensureLead, updateLead } from './crmLeads.js';
import { applyMigrations, loadMigrations } from './migrator.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const BY = 'ed@x.com';
const verdict = (keepScore: number): TriageVerdict => ({ keepScore, reason: 'mass-market', explanation: `Scored ${keepScore}`, usage: { input: 1, output: 1 } });
const bad = new HttpError(502, 'no usable answer', { service: 'ai', code: 'AI_INVALID_RESPONSE' });
const down = new HttpError(503, 'down', { service: 'ai', code: 'AI_PROVIDER_ERROR' });

test('field values read the same however the form sent them', () => {
  assert.equal(fieldText(['Yes', 'No box']), 'Yes, No box');
  assert.equal(fieldText(false), 'No');
  assert.equal(fieldText('  '), null);
  assert.equal(fieldText({}), null);
});

if (url) {
  describe('CRM lead triage (scratch Postgres)', () => {
    const schema = `crm_triage_test_${process.pid}`;
    let client: pg.Client;
    const add = (id: string, fields: Record<string, unknown>) => client.query(
      `INSERT INTO records (base_id, table_id, record_id, fields, source_created_at) VALUES ('b', 't', $1, $2::jsonb, now())`,
      [id, JSON.stringify({ 'Workflow Status': 'Pending Review', 'Workflow Source': 'JotForm', Make: 'Sony', ...fields })],
    );
    const patch = (id: string, fields: Record<string, unknown>) => client.query(`UPDATE records SET fields = fields || $2::jsonb WHERE record_id = $1`, [id, JSON.stringify(fields)]);
    const never = async (): Promise<TriageVerdict> => { throw new Error('should not be asked'); };

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      const all = await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations'));
      // 0033 and 0035 belong to other branches and may land first: 0034 must apply after a later one.
      const later = { version: '9035', name: 'later', sql: 'SELECT 1', checksum: 'x' };
      await applyMigrations(client, [...all.filter((migration) => migration.version !== '0034'), later]);
      assert.deepEqual((await applyMigrations(client, [...all, later])).applied, ['0034']);
      await add('a1', { 'Pick Up ID': '1', Model: 'receiver', 'Seller Email': 'ann@x.com' });
      await add('a2', { 'Pick Up ID': '1', Model: 'cassette deck' });
      await add('b1', { Make: 'McIntosh', Model: 'MC275', 'Workflow Source': 'SB form' });
      await add('c1', { 'Workflow Status': 'Unqualified' });
      await add('d1', { 'Workflow Source': 'Manual Entry' });
    });
    after(async () => {
      await client.query(`DROP SCHEMA ${schema} CASCADE`);
      await client.end();
    });

    test('checks each open quote request once, and changes nothing else', async () => {
      const before = (await client.query(`SELECT md5(string_agg(record_id || fields::text, '' ORDER BY record_id)) AS h FROM records`)).rows[0].h;
      const asked: TriageLead[] = [];
      const run = await runLeadTriage(client, async (lead) => { asked.push(lead); return verdict(lead.items[0].make === 'Sony' ? 29 : 30); });
      assert.deepEqual([run.checked, asked.map((lead) => lead.items.length).sort()], [2, [1, 2]]);
      assert.deepEqual((await listLeadTriage(client)).map((row) => [row.submissionKey, row.likelyJunk, row.reason]), [['1', true, 'mass-market'], ['b1', false, 'mass-market']]);
      assert.equal((await runLeadTriage(client, never)).waiting, 0);
      assert.equal((await client.query(`SELECT md5(string_agg(record_id || fields::text, '' ORDER BY record_id)) AS h FROM records`)).rows[0].h, before);
      assert.equal((await client.query(`SELECT count(*)::int AS n FROM crm_leads`)).rows[0].n, 0);
    });

    test('feedback is saved without making a lead, survives a new Pick Up ID and a recheck, and can be taken back', async () => {
      assert.equal((await saveTriageFeedback(client, '1', 'not-junk', BY))?.feedback, 'not-junk');
      assert.equal(await saveTriageFeedback(client, 'nope', 'agree', BY), null);
      assert.equal((await client.query(`SELECT count(*)::int AS n FROM crm_leads`)).rows[0].n, 0);
      await patch('a1', { 'Pick Up ID': '2' });
      await patch('a2', { 'Pick Up ID': '2', Model: 'open reel deck' });
      assert.equal((await runLeadTriage(client, async () => verdict(80))).checked, 1);
      assert.deepEqual((await listLeadTriage(client)).find((row) => row.submissionKey === '2'), {
        ...(await listLeadTriage(client)).find((row) => row.submissionKey === '2')!, likelyJunk: false, feedback: 'not-junk',
      });
      assert.equal((await saveTriageFeedback(client, '2', null, BY))?.feedback, null);
    });

    test('an unusable answer leaves the lead unflagged and is tried three times at most', async () => {
      await add('e1', { Model: 'mystery' });
      for (const waiting of [1, 1, 1, 0]) assert.equal((await runLeadTriage(client, async () => { throw bad; })).waiting, waiting);
      assert.equal((await listLeadTriage(client)).some((row) => row.submissionKey === 'e1'), false);
    });

    test('an outage is not held against the lead', async () => {
      await add('f1', { Model: 'tuner' });
      for (let i = 0; i < 5; i += 1) assert.equal((await runLeadTriage(client, async () => { throw down; })).providerErrors, 1);
      assert.equal((await runLeadTriage(client, async () => verdict(10))).checked, 1);
    });

    test('a lead someone is working on is not checked', async () => {
      await add('g1', { Model: 'walkman' });
      const id = await ensureLead(client, 'g1', BY);
      assert.ok((await listTriageCandidates(client)).some(({ ref }) => ref.recordId === 'g1'));
      await updateLead(client, id!, { status: 'working' }, BY);
      assert.ok(!(await listTriageCandidates(client)).some(({ ref }) => ref.recordId === 'g1'));
    });
  });
}

import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { addContent, addFact, listContent, listFacts, unknownFacts, updateContent, updateFact, type FactEditor } from './marketing.js';
import { applyMigrations, loadMigrations } from './migrator.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const writer: FactEditor = { email: 'pat@x.com', name: 'Pat', day: '2026-12-28' };
const adam: FactEditor = { email: 'adam@x.com', name: 'Adam', day: '2026-12-29' };

if (url) {
  describe('Marketing (scratch Postgres)', () => {
    const schema = `marketing_test_${process.pid}`;
    let client: pg.Client;
    const history = async (entity: string, id: string) => (await client.query(`SELECT op, fields, by_email FROM crm_audit_log WHERE entity = $1 AND entity_id = $2 ORDER BY id`, [entity, id])).rows;
    const fact = async (id: string) => (await listFacts(client, id))[0];

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
    });
    after(async () => {
      await client.query(`DROP SCHEMA ${schema} CASCADE`);
      await client.end();
    });

    test('starts with the plan in its ranked order, nothing confirmed, and every fact it needs', async () => {
      const items = await listContent(client);
      assert.deepEqual(items.map((item) => item.id), ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10']);
      const facts = await listFacts(client);
      assert.equal(facts.length, 14);
      assert.ok(facts.every((row) => row.status === 'to-confirm' && row.answer === null));
      assert.deepEqual(await unknownFacts(client, items.flatMap((item) => item.factIds)), []);
      assert.deepEqual(await unknownFacts(client, ['pickup', 'nope']), ['nope']);
    });

    test('moving a card changes only its stage, and saving the same date again logs nothing', async () => {
      const id = await addContent(client, { title: 'Sell a tuner?', site: 'both', stage: 'idea', questionIds: ['S1'], factIds: ['pickup'], owner: 'Pat', dueOn: '2027-01-31', draftUrl: null, publishedUrl: null, notes: null }, 'pat@x.com');
      assert.equal(await updateContent(client, id, { stage: 'facts' }, 'adam@x.com'), true);
      assert.equal(await updateContent(client, id, { stage: 'facts', dueOn: '2027-01-31', questionIds: ['S1'] }, 'adam@x.com'), true);
      const [item] = await listContent(client, id);
      assert.deepEqual([item.stage, item.title, item.owner, item.dueOn, item.questionIds, item.factIds], ['facts', 'Sell a tuner?', 'Pat', '2027-01-31', ['S1'], ['pickup']]);
      const log = await history('marketing-content', id);
      assert.deepEqual(log.map((row) => row.op), ['create', 'update']);
      assert.deepEqual([log[1].fields, log[1].by_email], [{ stage: { from: 'idea', to: 'facts' } }, 'adam@x.com']);
      assert.equal(await updateContent(client, 'nope', { stage: 'idea' }, 'x'), false);
    });

    test('a fact needs an answer before it is confirmed, and keeps who confirmed it', async () => {
      const id = await addFact(client, { topic: 'Selling', question: 'Cash?', answer: null }, writer.email);
      assert.equal(await updateFact(client, id, { status: 'confirmed' }, adam), 'needs-answer');
      assert.equal(await updateFact(client, id, { answer: 'Yes' }, writer), 'saved');
      assert.equal((await fact(id)).status, 'to-confirm');
      assert.equal(await updateFact(client, id, { status: 'confirmed' }, adam), 'saved');
      assert.deepEqual([(await fact(id)).confirmedBy, (await fact(id)).confirmedOn], ['Adam', '2026-12-29']);
      assert.equal(await updateFact(client, 'nope', { answer: 'x' }, adam), 'missing');
    });

    test('new words on a confirmed fact are stamped again, a new topic is not, and it can be reopened', async () => {
      const id = await addFact(client, { topic: 'Selling', question: 'Checks?', answer: 'Yes' }, writer.email);
      await updateFact(client, id, { status: 'confirmed' }, adam);
      const jarret: FactEditor = { ...adam, name: 'Jarret', day: '2026-12-30' };
      await updateFact(client, id, { topic: 'Payment' }, jarret);
      assert.deepEqual([(await fact(id)).confirmedBy, (await fact(id)).confirmedOn], ['Adam', '2026-12-29']);
      await updateFact(client, id, { answer: 'Bank checks only' }, jarret);
      assert.deepEqual([(await fact(id)).confirmedBy, (await fact(id)).confirmedOn], ['Jarret', '2026-12-30']);
      assert.equal(await updateFact(client, id, { answer: null }, jarret), 'needs-answer');
      await updateFact(client, id, { status: 'to-confirm' }, jarret);
      const reopened = await fact(id);
      assert.deepEqual([reopened.status, reopened.answer, reopened.confirmedBy, reopened.confirmedOn], ['to-confirm', 'Bank checks only', null, null]);
    });
  });
} else {
  test('Marketing (scratch Postgres)', { skip: 'POSTGRES_TEST_URL is not set' }, () => {});
}

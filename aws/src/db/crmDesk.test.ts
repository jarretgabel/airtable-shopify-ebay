import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  createInquiry, createPickup, createTradeIn, getInquiry, getPickup, getTradeIn, listInquiries, listPickups, listTradeIns, updateInquiry, updatePickup, updateTradeIn,
  type PickupInput, type TradeInInput,
} from './crmDesk.js';
import { applyMigrations, loadMigrations } from './migrator.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const BY = 'ed@x.com';
const NO_ID = '11111111-1111-4111-8111-111111111111';

if (url) {
  describe('CRM pickups, trade-ins and questions (scratch Postgres)', () => {
    const schema = `crm_desk_test_${process.pid}`;
    let client: pg.Client;
    let contactId: string;
    const pickup = (extra: Partial<PickupInput> = {}): PickupInput => ({
      contactId: null, personName: 'Pat', phone: null, address: '1 Main St', day: null, window: null, items: '2 speakers', crew: null, notes: null, ...extra,
    });
    const tradeIn = (extra: Partial<TradeInInput> = {}): TradeInInput => ({
      contactId, personName: null, tradingIn: 'Amp', toward: null, offerCents: null, stage: 'requested', owner: null, notes: null, ...extra,
    });
    const history = async (id: string) => (await client.query(`SELECT entity, op, fields, by_email FROM crm_audit_log WHERE entity_id = $1 ORDER BY id`, [id])).rows;

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
      contactId = (await client.query(`INSERT INTO contacts (email, alternate_emails, phone) VALUES ('ann@x.com', '{Old@x.com}', '2125550100') RETURNING id`)).rows[0].id;
    });
    after(async () => { await client.query(`DROP SCHEMA ${schema} CASCADE`); await client.end(); });

    test('a pickup needs a day until one is set, and finishing it keeps the day', async () => {
      const id = await createPickup(client, pickup(), BY);
      assert.equal((await getPickup(client, id))?.status, 'requested');
      assert.equal(await updatePickup(client, id, { details: pickup({ day: '2026-12-30' }) }, BY), true);
      const scheduled = await getPickup(client, id);
      assert.deepEqual([scheduled?.status, scheduled?.day, scheduled?.contactName], ['scheduled', '2026-12-30', 'Pat']);

      await updatePickup(client, id, { status: 'done' }, BY);
      await updatePickup(client, id, { details: pickup({ day: '2026-12-30', notes: 'Left the stands' }) }, BY);
      assert.equal((await getPickup(client, id))?.status, 'done');
      await updatePickup(client, id, { status: 'open' }, BY);
      assert.equal((await getPickup(client, id))?.status, 'scheduled');
      await updatePickup(client, id, { details: pickup() }, BY);
      assert.equal((await getPickup(client, id))?.status, 'requested');
    });

    test('a pickup with a contact uses their phone unless it has its own', async () => {
      const id = await createPickup(client, pickup({ contactId, personName: 'ignored' }), BY);
      const saved = await getPickup(client, id);
      assert.deepEqual([saved?.contactName, saved?.contactPhone, saved?.phone], ['ann@x.com', '2125550100', null]);
      await updatePickup(client, id, { details: pickup({ contactId, phone: '9175550100' }) }, BY);
      assert.equal((await getPickup(client, id))?.contactPhone, '9175550100');
    });

    test('unfinished pickups are listed first, and an unknown one is not saved', async () => {
      const id = await createPickup(client, pickup({ day: '2026-12-01' }), BY);
      await updatePickup(client, id, { status: 'cancelled' }, BY);
      assert.equal((await listPickups(client)).at(-1)?.id, id);
      assert.equal(await updatePickup(client, NO_ID, { status: 'done' }, BY), false);
    });

    test('a trade-in restarts its clock only when the stage changes, and keeps its history', async () => {
      const id = await createTradeIn(client, tradeIn(), BY);
      await client.query(`UPDATE crm_trade_ins SET stage_changed_at = '2026-12-01T00:00:00Z' WHERE id = $1`, [id]);
      await updateTradeIn(client, id, tradeIn({ notes: 'Has the box' }), BY);
      assert.equal((await getTradeIn(client, id))?.stageChangedAt, '2026-12-01T00:00:00.000Z');
      await updateTradeIn(client, id, tradeIn({ notes: 'Has the box', stage: 'offered', offerCents: 180000 }), 'sam@x.com');
      const saved = await getTradeIn(client, id);
      assert.deepEqual([saved?.stage, saved?.offerCents, saved?.contactEmail], ['offered', 180000, 'ann@x.com']);
      assert.notEqual(saved?.stageChangedAt, '2026-12-01T00:00:00.000Z');

      const rows = await history(id);
      assert.deepEqual(rows.map((row) => [row.entity, row.op, row.by_email]), [['trade-in', 'create', BY], ['trade-in', 'update', BY], ['trade-in', 'update', 'sam@x.com']]);
      assert.deepEqual(rows[1].fields, { notes: { from: null, to: 'Has the box' } });

      await updateTradeIn(client, id, tradeIn({ notes: 'Has the box', stage: 'offered', offerCents: 180000 }), BY);
      assert.equal((await history(id)).length, 3);
      assert.equal((await listTradeIns(client))[0].id, id);
    });

    test('a question links to a known email, and answering it can be undone', async () => {
      const input = { channel: 'phone' as const, fromName: 'Ann', fromEmail: 'old@x.com', fromPhone: null, subject: null, message: 'Is it still here?' };
      const id = await createInquiry(client, input, BY);
      const saved = await getInquiry(client, id);
      assert.deepEqual([saved?.status, saved?.contactId, saved?.fromName, saved?.fromEmail, saved?.resolvedAt], ['open', contactId, 'Ann', 'old@x.com', null]);

      await updateInquiry(client, id, { status: 'answered' }, BY);
      const answeredAt = (await getInquiry(client, id))?.resolvedAt;
      assert.ok(answeredAt);
      await updateInquiry(client, id, { status: 'answered' }, BY);
      assert.equal((await getInquiry(client, id))?.resolvedAt, answeredAt);
      await updateInquiry(client, id, { status: 'open' }, BY);
      assert.equal((await getInquiry(client, id))?.resolvedAt, null);
      await updateInquiry(client, id, { owner: BY }, BY);
      const owned = await getInquiry(client, id);
      assert.deepEqual([owned?.owner, owned?.status], [BY, 'open']);
      await updateInquiry(client, id, { owner: null }, BY);
      assert.equal((await getInquiry(client, id))?.owner, null);

      assert.equal((await getInquiry(client, id))?.dealId, null);
      const dealId = (await client.query(`INSERT INTO crm_deals (track, stage, title, inquiry_id) VALUES ('sell', 'new', 'Amp', $1) RETURNING id`, [id])).rows[0].id;
      assert.equal((await getInquiry(client, id))?.dealId, dealId);
      await client.query(`UPDATE crm_deals SET archived_at = now() WHERE id = $1`, [dealId]);
      assert.equal((await getInquiry(client, id))?.dealId, null);

      const unknown = await createInquiry(client, { ...input, fromEmail: null }, BY);
      assert.equal((await getInquiry(client, unknown))?.contactId, null);
      assert.equal((await listInquiries(client)).length, 2);
    });
  });
} else {
  test('CRM pickups, trade-ins and questions (skipped: POSTGRES_TEST_URL not set)', { skip: true }, () => undefined);
}

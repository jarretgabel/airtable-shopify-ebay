import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { addInteraction, getContactDetail } from './crm.js';
import { addImage, listImages } from './crmImages.js';
import {
  addLeadInteraction, createHandLead, ensureLead, findLeadId, getLead, listLeadInteractions, listLeads, listStatusEvents, updateHandLead, updateLead,
} from './crmLeads.js';
import { listOptions, saveOptions } from './crmOptions.js';
import { applyMigrations, loadMigrations } from './migrator.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const BY = 'ed@x.com';

if (url) {
  describe('CRM leads (scratch Postgres)', () => {
    const schema = `crm_leads_test_${process.pid}`;
    let client: pg.Client;
    let contactId: string;

    const connect = async () => {
      const next = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await next.connect();
      return next;
    };
    const addRecord = (id: string, pickUpId: string | null, createdAt = '2026-12-01T00:00:00Z') => client.query(
      `INSERT INTO records (base_id, table_id, record_id, fields, source_created_at) VALUES ('b', 't', $1, $2::jsonb, $3)`,
      [id, JSON.stringify({ 'Workflow Status': 'Pending Review', ...(pickUpId ? { 'Pick Up ID': pickUpId } : {}) }), createdAt],
    );
    const setPickUpId = (id: string, pickUpId: string) => client.query(
      `UPDATE records SET fields = fields || jsonb_build_object('Pick Up ID', $2::text) WHERE record_id = $1`, [id, pickUpId],
    );

    before(async () => {
      client = await connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
      contactId = (await client.query(`INSERT INTO contacts (email) VALUES ('ann@x.com') RETURNING id`)).rows[0].id;
    });

    after(async () => {
      await client.query(`DROP SCHEMA ${schema} CASCADE`);
      await client.end();
    });

    test('a quote request has no lead until the first save, then keeps the date it arrived', async () => {
      await addRecord('recA1', '1001');
      await addRecord('recA2', '1001');
      await client.query(`INSERT INTO items (source_record_id, seller_contact_id) VALUES ('recA1', $1)`, [contactId]);
      assert.equal(await findLeadId(client, '1001'), null);

      const id = await ensureLead(client, '1001', BY);
      assert.ok(id);
      assert.equal(await ensureLead(client, '1001', BY), id);
      const lead = await getLead(client, id);
      assert.equal(lead?.submissionKey, '1001');
      assert.equal(lead?.status, 'new');
      assert.equal(lead?.statusChangedAt, '2026-12-01T00:00:00.000Z');
      assert.equal(lead?.contactId, contactId);
      assert.equal((await client.query(`SELECT count(*)::int AS n FROM crm_lead_items WHERE lead_id = $1`, [id])).rows[0].n, 2);
    });

    test('a key that matches nothing makes no lead', async () => {
      assert.equal(await ensureLead(client, 'nope', BY), null);
      assert.equal(await ensureLead(client, '11111111-1111-4111-8111-111111111111', BY), null);
    });

    test('a status is kept when the Pick Up ID is added or changed later', async () => {
      await addRecord('recB', null);
      const id = await ensureLead(client, 'recB', BY);
      assert.ok(id);
      await updateLead(client, id, { status: 'working' }, BY);
      for (const pickUpId of ['2001', '2002']) {
        await setPickUpId('recB', pickUpId);
        assert.equal(await findLeadId(client, pickUpId), id);
        assert.equal((await getLead(client, id))?.submissionKey, pickUpId);
      }
      assert.equal((await getLead(client, id))?.status, 'working');
    });

    test('when two saved leads end up with one Pick Up ID, the newest change is listed last and used for saves', async () => {
      await addRecord('recC1', null);
      await addRecord('recC2', null);
      const first = await ensureLead(client, 'recC1', BY);
      const second = await ensureLead(client, 'recC2', BY);
      assert.ok(first && second);
      await updateLead(client, first, { status: 'follow-up-1' }, BY);
      await setPickUpId('recC1', '3001');
      await setPickUpId('recC2', '3001');
      assert.equal((await listLeads(client)).filter((lead) => lead.submissionKey === '3001').at(-1)?.id, first);
      assert.equal(await ensureLead(client, '3001', BY), first);
    });

    test('two people saving the same quote request at once make one lead', async () => {
      await addRecord('recD', '4001');
      const other = await connect();
      try {
        await other.query(`SET search_path TO ${schema}`);
        await client.query('BEGIN');
        const first = await ensureLead(client, '4001', BY);
        await other.query('BEGIN');
        const waiting = ensureLead(other, '4001', 'adam@x.com');
        await client.query('COMMIT');
        assert.equal(await waiting, first);
        await other.query('COMMIT');
      } finally {
        await other.end();
      }
    });

    test('status changes keep a history, and a reason only stays while unqualified', async () => {
      const id = await createHandLead(client, { title: 'MC275', personName: 'Ann', email: 'ann@x.com', phone: null, zipCode: null, source: 'Phone' }, BY);
      await updateLead(client, id, { status: 'unqualified', reason: 'Spam' }, BY);
      assert.equal((await getLead(client, id))?.reason, 'Spam');
      const changedAt = (await getLead(client, id))?.statusChangedAt;
      await updateLead(client, id, { owner: 'adam@x.com' }, BY);
      assert.equal((await getLead(client, id))?.statusChangedAt, changedAt);
      await updateLead(client, id, { status: 'working' }, BY);
      const lead = await getLead(client, id);
      assert.equal(lead?.reason, null);
      assert.equal(lead?.submissionKey, null);
      assert.equal(lead?.contactId, contactId);
      const events = (await listStatusEvents(client, null, null)).filter((event) => event.entityId === id).map((event) => [event.fromStatus, event.toStatus]);
      assert.deepEqual(events, [['unqualified', 'working'], ['new', 'unqualified'], [null, 'new']]);
      assert.equal((await client.query(`SELECT count(*)::int AS n FROM crm_audit_log WHERE entity_id = $1`, [id])).rows[0].n, 4);
      await assert.rejects(client.query(`UPDATE crm_leads SET status = 'unqualified' WHERE id = $1`, [id]), /check constraint/);
    });

    test('a hand-added lead can be corrected, and a new email finds its contact', async () => {
      const typed = { title: 'Amp', personName: 'Ann', email: null, phone: '5551234567', zipCode: null, source: 'Phone' };
      const id = await createHandLead(client, typed, BY);
      assert.equal((await getLead(client, id))?.contactId, null);
      assert.equal(await updateHandLead(client, id, { ...typed, title: 'MC275', email: 'ann@x.com' }, BY), true);
      const lead = await getLead(client, id);
      assert.deepEqual([lead?.title, lead?.email, lead?.phone, lead?.contactId, lead?.status], ['MC275', 'ann@x.com', '5551234567', contactId, 'new']);
      const log = (await client.query(`SELECT fields FROM crm_audit_log WHERE entity_id = $1 AND op = 'update'`, [id])).rows;
      assert.deepEqual(log.map((row) => Object.keys(row.fields).sort()), [['email', 'title']]);
      await addRecord('recHand', null);
      const request = await ensureLead(client, 'recHand', BY);
      assert.ok(request);
      assert.equal(await updateHandLead(client, request, typed, BY), false);
    });

    test('notes work for a lead who is not a contact, and calls count as contact', async () => {
      const id = await createHandLead(client, { title: 'Speakers', personName: 'Bob', email: null, phone: '5551234567', zipCode: null, source: 'Phone' }, BY);
      await addLeadInteraction(client, id, { kind: 'note', summary: 'Ask Adam', important: true, mentions: ['adam@x.com'] }, BY);
      assert.equal((await getLead(client, id))?.lastContactAt, null);
      await addLeadInteraction(client, id, { kind: 'call', summary: 'Left a message', important: false, mentions: [] }, BY);
      assert.ok((await getLead(client, id))?.lastContactAt);
      const note = (await listLeadInteractions(client, id)).find((item) => item.kind === 'note');
      assert.deepEqual([note?.important, note?.mentions], [true, ['adam@x.com']]);
      await assert.rejects(client.query(`INSERT INTO interactions (kind) VALUES ('note')`), /interactions_about_check/);
      assert.equal(await addInteraction(client, contactId, 'call', 'Existing route', BY), true);
      assert.ok((await getContactDetail(client, contactId))?.interactions.some((item) => item.summary === 'Existing route'));
    });

    test('saving the same photo twice keeps one', async () => {
      const id = await ensureLead(client, '1001', BY);
      assert.ok(id);
      const image = { storageKey: `crm/leads/${id}/a.jpg`, filename: 'a.jpg', contentType: 'image/jpeg', sizeBytes: 4 };
      await addImage(client, 'lead', id, image, BY);
      await addImage(client, 'lead', id, image, BY);
      assert.equal((await listImages(client, 'lead', id)).length, 1);
    });

    test('saving a list replaces it in order, and a removed entry can come back', async () => {
      const save = (values: string[]) => saveOptions(client, 'source', values.map((value) => ({ value, followUpDays: null })), BY);
      const read = async () => (await listOptions(client)).filter((option) => option.kind === 'source').map((option) => option.value);
      await save(['Phone', 'Email', 'Walk-in']);
      await save(['Walk-in', 'Phone']);
      assert.deepEqual(await read(), ['Walk-in', 'Phone']);
      await save(['Email', 'Walk-in']);
      assert.deepEqual(await read(), ['Email', 'Walk-in']);
      await saveOptions(client, 'deal-stage', [{ value: 'quote-sent', followUpDays: 10 }], BY);
      assert.equal((await listOptions(client)).find((option) => option.kind === 'deal-stage')?.followUpDays, 10);
    });
  });
} else {
  test('CRM leads (skipped: POSTGRES_TEST_URL not set)', { skip: true }, () => undefined);
}

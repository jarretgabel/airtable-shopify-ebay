import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { addFollowUp, closeFollowUp, getContactDetail } from './crm.js';
import { addRecordFollowUp, listDueFollowUps, listRecordFollowUps } from './crmFollowUps.js';
import {
  addDealInteraction, createDeal, DEAL_STAGES, findLeadDeal, getDeal, listDealInteractions, listDeals, missingRecords, updateDeal, type NewDeal,
} from './crmDeals.js';
import { addImage, listImages } from './crmImages.js';
import { addLeadInteraction, ensureLead, getLead, listStatusEvents } from './crmLeads.js';
import { applyMigrations, loadMigrations } from './migrator.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const BY = 'ed@x.com';
const DEAL: NewDeal = {
  track: 'buy', stage: 'potential', closeReason: null, title: 'MC275', valueCents: 125000, expectedOn: '2027-01-15', contactId: null, personName: 'Ann',
  email: null, phone: '5551234567', owner: null, nextStep: null, source: 'Phone', notes: null, inquiryId: null, itemRecordIds: [],
};

if (url) {
  describe('CRM deals (scratch Postgres)', () => {
    const schema = `crm_deals_test_${process.pid}`;
    let client: pg.Client;
    let contactId: string;

    const newLead = async (recordId: string) => {
      await client.query(
        `INSERT INTO records (base_id, table_id, record_id, fields) VALUES ('b', 't', $1, '{"Workflow Status":"Pending Review"}'::jsonb)`, [recordId],
      );
      const id = await ensureLead(client, recordId, BY);
      assert.ok(id);
      return id;
    };

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      await applyMigrations(client, await loadMigrations(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')));
      contactId = (await client.query(`INSERT INTO contacts (email, name, phone) VALUES ('ann@x.com', 'Ann Smith', '5550000000') RETURNING id`)).rows[0].id;
    });

    after(async () => {
      await client.query(`DROP SCHEMA ${schema} CASCADE`);
      await client.end();
    });

    test('a deal keeps every field, with its first history row', async () => {
      await newLead('recA');
      const id = await createDeal(client, { ...DEAL, itemRecordIds: ['recA'] }, null, BY);
      const deal = await getDeal(client, id);
      assert.deepEqual(
        [deal?.title, deal?.valueCents, deal?.expectedOn, deal?.contactName, deal?.contactPhone, deal?.itemRecordIds, deal?.leadId, deal?.lastContactAt],
        ['MC275', 125000, '2027-01-15', 'Ann', '5551234567', ['recA'], null, null],
      );
      assert.ok((await listDeals(client)).some((row) => row.id === id));
      const events = (await listStatusEvents(client, null, null)).filter((event) => event.entityId === id);
      assert.deepEqual(events.map((event) => [event.entity, event.fromStatus, event.toStatus]), [['deal', null, 'potential']]);
      assert.deepEqual(await missingRecords(client, ['recA', 'recGone']), ['recGone']);
    });

    test('a deal made from a lead converts it, finds the contact, and shows the lead\'s notes and photos', async () => {
      const leadId = await newLead('recB');
      await addLeadInteraction(client, leadId, { kind: 'call', summary: 'Asked about tubes', important: false, mentions: [] }, BY);
      await addImage(client, 'lead', leadId, { storageKey: 'crm/leads/b/a.jpg', filename: 'a.jpg', contentType: 'image/jpeg', sizeBytes: 4 }, BY);
      assert.equal(await findLeadDeal(client, leadId), null);

      const id = await createDeal(client, { ...DEAL, email: 'ann@x.com' }, leadId, BY);
      const lead = await getLead(client, leadId);
      assert.deepEqual([lead?.status, lead?.dealId], ['converted', id]);
      assert.equal(await findLeadDeal(client, leadId), id);
      const deal = await getDeal(client, id);
      assert.deepEqual([deal?.leadId, deal?.contactId, deal?.contactName], [leadId, contactId, 'Ann Smith']);
      assert.ok(deal?.lastContactAt);

      await addDealInteraction(client, id, { kind: 'note', summary: 'Quote $900', important: true, mentions: [BY] }, BY);
      assert.deepEqual((await listDealInteractions(client, id)).map((note) => note.summary).sort(), ['Asked about tubes', 'Quote $900']);
      await addImage(client, 'deal', id, { storageKey: 'crm/deals/b/b.jpg', filename: 'b.jpg', contentType: 'image/jpeg', sizeBytes: 4 }, BY);
      assert.equal((await listImages(client, 'deal', id)).length, 2);
      assert.equal((await listImages(client, 'lead', leadId)).length, 1);
      await assert.rejects(createDeal(client, DEAL, leadId, BY), /crm_deals_lead_idx/);
    });

    test('a failed deal leaves the lead as it was', async () => {
      const leadId = await newLead('recC');
      await client.query('BEGIN');
      await assert.rejects(createDeal(client, { ...DEAL, stage: 'quoted' }, leadId, BY), /crm_deals_stage_check/);
      await client.query('ROLLBACK');
      assert.equal((await getLead(client, leadId))?.status, 'new');
    });

    test('moving a stage restarts its clock and keeps history; other edits do not', async () => {
      const id = await createDeal(client, DEAL, null, BY);
      await client.query(`UPDATE crm_deals SET stage_changed_at = '2026-12-01' WHERE id = $1`, [id]);
      await updateDeal(client, id, { title: 'MC275 pair', valueCents: 125000, expectedOn: '2027-01-15' }, BY);
      assert.match((await getDeal(client, id))?.stageChangedAt ?? '', /^2026-(12-01|11-30)/);
      await updateDeal(client, id, { stage: 'lost', closeReason: 'Offer too low' }, BY);
      assert.equal((await getDeal(client, id))?.closeReason, 'Offer too low');
      await updateDeal(client, id, { stage: 'quote-sent' }, BY);
      const deal = await getDeal(client, id);
      assert.equal(deal?.closeReason, null);
      assert.notEqual(deal?.stageChangedAt.slice(0, 7), '2026-11');
      const events = (await listStatusEvents(client, null, null)).filter((event) => event.entityId === id).map((event) => event.toStatus);
      assert.deepEqual(events, ['quote-sent', 'lost', 'potential']);
      const log = (await client.query(`SELECT fields FROM crm_audit_log WHERE entity_id = $1 AND op = 'update' ORDER BY id`, [id])).rows;
      assert.deepEqual(log.map((row) => Object.keys(row.fields).sort()), [['title'], ['close_reason', 'stage'], ['close_reason', 'stage']]);
    });

    test('changing who a deal is with drops the last person\'s email and phone', async () => {
      const id = await createDeal(client, { ...DEAL, contactId, email: 'old@x.com' }, null, BY);
      await updateDeal(client, id, { contactId: null, personName: 'Bob' }, BY);
      const deal = await getDeal(client, id);
      assert.deepEqual([deal?.contactId, deal?.contactName, deal?.contactEmail, deal?.contactPhone], [null, 'Bob', null, null]);
    });

    test('the database accepts every stage the app uses, and needs a reason for lost', async () => {
      for (const track of ['buy', 'sell'] as const) {
        for (const stage of DEAL_STAGES[track]) await createDeal(client, { ...DEAL, track, stage, closeReason: 'Other' }, null, BY);
      }
      await assert.rejects(createDeal(client, { ...DEAL, stage: 'lost' }, null, BY), /crm_deals_reason_check/);
    });

    test('follow-ups list with or without a contact, soonest first, and only as far ahead as asked', async () => {
      const id = await createDeal(client, DEAL, null, BY);
      const soon = new Date(Date.now() + 3 * 86_400_000).toISOString();
      await addRecordFollowUp(client, 'deal', id, { dueAt: '2026-12-02T00:00:00Z', note: 'Chase', owner: BY }, BY);
      await addRecordFollowUp(client, 'deal', id, { dueAt: soon, note: 'Later', owner: null }, BY);
      await assert.rejects(client.query(`INSERT INTO follow_ups (due_at) VALUES (now())`), /follow_ups_about_check/);
      assert.equal(await addFollowUp(client, contactId, '2026-12-01T00:00:00Z', 'Call', BY), true);
      const due = await listDueFollowUps(client);
      assert.deepEqual(due.map((row) => [row.note, row.contactName, row.contactId, row.dealId, row.title, row.owner]), [
        ['Call', 'Ann Smith', contactId, null, null, null], ['Chase', 'Ann', null, id, 'MC275', BY],
      ]);
      assert.deepEqual((await listDueFollowUps(client, 2)).map((row) => row.note), ['Call', 'Chase']);
      assert.deepEqual((await listDueFollowUps(client, 4)).map((row) => row.note), ['Call', 'Chase', 'Later']);
      assert.equal(await closeFollowUp(client, due[1].id, 'done'), true);
      assert.deepEqual((await listRecordFollowUps(client, 'deal', id)).map((row) => row.note), ['Later']);
      await client.query(`DELETE FROM follow_ups`);
    });

    test("a lead's follow-up names the seller, moves to its deal, and shows on their contact", async () => {
      await client.query(
        `INSERT INTO records (base_id, table_id, record_id, fields) VALUES ('b', 't', 'recF', '{"Workflow Status":"Pending Review","Pick Up ID":"PU-9","Make":"Marantz","Model":"2270","Acquired From":"Sam"}'::jsonb)`,
      );
      const leadId = await ensureLead(client, 'PU-9', BY);
      assert.ok(leadId);
      await addRecordFollowUp(client, 'lead', leadId, { dueAt: '2026-12-01T00:00:00Z', note: 'Ask for photos', owner: null }, BY);
      const [onLead] = await listDueFollowUps(client);
      assert.deepEqual([onLead.contactName, onLead.leadKey, onLead.title, onLead.dealId, onLead.contactId], ['Sam', 'PU-9', 'Marantz 2270', null, null]);

      const dealId = await createDeal(client, { ...DEAL, contactId }, leadId, BY);
      const rows = await listDueFollowUps(client);
      assert.deepEqual(rows.map((row) => [row.dealId, row.contactName]), [[dealId, 'Ann Smith']]);
      assert.deepEqual((await listRecordFollowUps(client, 'deal', dealId)).map((row) => row.note), ['Ask for photos']);
      await addRecordFollowUp(client, 'deal', dealId, { dueAt: '2026-12-03T00:00:00Z', note: 'Book pickup', owner: null }, BY);
      assert.deepEqual((await getContactDetail(client, contactId))?.followUps.map((row) => row.note), ['Book pickup']);
      assert.deepEqual((await listRecordFollowUps(client, 'lead', leadId)).map((row) => row.note), ['Ask for photos']);
    });
  });
} else {
  test('CRM deals (skipped: POSTGRES_TEST_URL not set)', { skip: true }, () => undefined);
}

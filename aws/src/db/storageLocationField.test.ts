import assert from 'node:assert/strict';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { applyMigrations, loadMigrations } from './migrator.js';

// Needs a scratch Postgres: POSTGRES_TEST_URL=postgres://... npm test. Skipped otherwise.
const url = process.env.POSTGRES_TEST_URL;
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations');

if (url) {
  describe('Storage Location field registration (scratch Postgres)', () => {
    const schema = `storage_location_test_${process.pid}`;
    let client: pg.Client;

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      const migrations = await loadMigrations(dir);
      // Load field metadata the way the backfill does, then apply the Storage Location migration on top.
      await applyMigrations(client, migrations.filter((m) => m.version < '0027'));
      await client.query(
        `INSERT INTO airtable_fields (base_id, table_id, field_id, name, type) VALUES
           ('app1', 'tblWorkflow', 'fldStatus', 'Workflow Status', 'singleSelect'),
           ('app1', 'tblUsers', 'fldEmail', 'Email', 'email')`,
      );
      await applyMigrations(client, migrations);
    });

    after(async () => {
      await client.query(`DROP SCHEMA ${schema} CASCADE`);
      await client.end();
    });

    test('registers Storage Location only on the table with Workflow Status', async () => {
      const rows = await client.query(`SELECT table_id, type FROM airtable_fields WHERE name = 'Storage Location'`);
      assert.deepEqual(rows.rows, [{ table_id: 'tblWorkflow', type: 'singleLineText' }]);
    });
  });
}

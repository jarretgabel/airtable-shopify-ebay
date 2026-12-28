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
  describe('Retail Price field registration (scratch Postgres)', () => {
    const schema = `retail_price_test_${process.pid}`;
    let client: pg.Client;

    before(async () => {
      client = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : { rejectUnauthorized: false } });
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      const migrations = await loadMigrations(dir);
      // Load field metadata the way the backfill does, then apply the Retail Price migration on top.
      await applyMigrations(client, migrations.filter((m) => m.version < '0032'));
      await client.query(
        `INSERT INTO source_fields (base_id, table_id, field_id, name, type) VALUES
           ('app1', 'tblWorkflow', 'fldStatus', 'Workflow Status', 'singleSelect'),
           ('app1', 'tblUsers', 'fldEmail', 'Email', 'email')`,
      );
      await applyMigrations(client, migrations);
    });

    after(async () => {
      await client.query(`DROP SCHEMA ${schema} CASCADE`);
      await client.end();
    });

    test('registers Retail Price only on the table with Workflow Status', async () => {
      const rows = await client.query(`SELECT table_id, type FROM source_fields WHERE name = 'Retail Price'`);
      assert.deepEqual(rows.rows, [{ table_id: 'tblWorkflow', type: 'currency' }]);
    });

    test('adds a retail price column to items', async () => {
      const { rows } = await client.query(`SELECT data_type FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'items' AND column_name = 'retail_price'`, [schema]);
      assert.deepEqual(rows, [{ data_type: 'numeric' }]);
    });
  });
}

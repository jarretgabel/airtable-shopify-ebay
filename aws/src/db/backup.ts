import { gunzipSync, gzipSync } from 'node:zlib';
import type { Pool } from 'pg';

export interface BackupStore {
  put(key: string, body: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
}

export interface BackupManifest {
  createdAt: string;
  tables: Record<string, number>;
}

type Queryable = Pick<Pool, 'query'>;

const SAFE_NAME = /^[a-z_][a-z0-9_]*$/;

function assertSafe(name: string): string {
  if (!SAFE_NAME.test(name)) throw new Error(`Refusing to back up table with unexpected name: ${name}`);
  return `"${name}"`;
}

async function listTables(pool: Queryable): Promise<string[]> {
  const result = await pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name`,
  );
  return result.rows.map((row) => row.table_name);
}

/** One gzipped JSON-lines file per table plus manifest.json, written last so an incomplete backup has no manifest. */
export async function exportBackup(pool: Queryable, store: BackupStore, prefix: string, now = new Date()): Promise<BackupManifest> {
  const manifest: BackupManifest = { createdAt: now.toISOString(), tables: {} };
  for (const table of await listTables(pool)) {
    const result = await pool.query<{ row: unknown }>(`SELECT to_jsonb(t) AS row FROM ${assertSafe(table)} t`);
    const lines = result.rows.map((r) => JSON.stringify(r.row));
    await store.put(`${prefix}${table}.ndjson.gz`, gzipSync(Buffer.from(lines.join('\n'))));
    manifest.tables[table] = lines.length;
  }
  await store.put(`${prefix}manifest.json`, Buffer.from(JSON.stringify(manifest, null, 2)));
  return manifest;
}

/** Parents before children, so foreign keys hold while loading. */
async function orderByDependencies(pool: Queryable, tables: string[]): Promise<string[]> {
  const fks = await pool.query<{ child: string; parent: string }>(
    `SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent
     FROM pg_constraint c WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace`,
  );
  const unquote = (name: string) => name.replace(/^"|"$/g, '').replace(/^[^.]*\./, '');
  const parents = new Map<string, Set<string>>(tables.map((t) => [t, new Set<string>()]));
  for (const fk of fks.rows) {
    const child = unquote(fk.child);
    const parent = unquote(fk.parent);
    if (child !== parent && parents.has(child) && parents.has(parent)) parents.get(child)!.add(parent);
  }
  const ordered: string[] = [];
  const remaining = new Set(tables);
  while (remaining.size) {
    const ready = [...remaining].filter((t) => [...parents.get(t)!].every((p) => !remaining.has(p)));
    if (!ready.length) throw new Error('Circular foreign keys between tables; cannot order the restore.');
    for (const t of ready) {
      ordered.push(t);
      remaining.delete(t);
    }
  }
  return ordered;
}

/** Columns that point to another row of the same table, like contacts.merged_into. */
async function selfReferences(pool: Queryable, quoted: string): Promise<string[]> {
  const result = await pool.query<{ name: string }>(
    `SELECT a.attname AS name FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
     WHERE c.contype = 'f' AND c.conrelid = $1::regclass AND c.confrelid = c.conrelid`,
    [quoted],
  );
  return result.rows.map((row) => row.name);
}

const BATCH = 500;

/** Loads a backup into an already-migrated, empty database and checks the row counts against the manifest. */
export async function restoreBackup(pool: Queryable, store: BackupStore, prefix: string): Promise<BackupManifest> {
  const manifest = JSON.parse((await store.get(`${prefix}manifest.json`)).toString('utf8')) as BackupManifest;
  const present = new Set(await listTables(pool));

  for (const table of Object.keys(manifest.tables)) {
    if (!present.has(table)) throw new Error(`Target database has no table ${table}; run migrations first.`);
    const existing = await pool.query(`SELECT 1 FROM ${assertSafe(table)} LIMIT 1`);
    // schema_migrations is filled by the migrator itself, so it is the one table allowed to have rows.
    if (existing.rowCount && table !== 'schema_migrations') throw new Error(`Target table ${table} is not empty; restore into a fresh database.`);
  }

  const order = await orderByDependencies(pool, Object.keys(manifest.tables));
  for (const table of order) {
    const expected = manifest.tables[table];
    const quoted = assertSafe(table);
    const cols = await pool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 AND is_generated = 'NEVER' ORDER BY ordinal_position`,
      [table],
    );
    const columns = cols.rows.map((c) => assertSafe(c.column_name)).join(', ');
    if (table === 'schema_migrations') await pool.query(`DELETE FROM ${quoted}`);
    const text = gunzipSync(await store.get(`${prefix}${table}.ndjson.gz`)).toString('utf8');
    const rows = text ? text.split('\n').map((line) => JSON.parse(line) as Record<string, unknown>) : [];
    // Rows that point to nothing go first, so the ones that point to them load after. Enough while no pointer leads to another.
    const self = await selfReferences(pool, quoted);
    const points = (row: Record<string, unknown>) => Number(self.some((column) => row[column] != null));
    if (self.length) rows.sort((a, b) => points(a) - points(b));
    for (let i = 0; i < rows.length; i += BATCH) {
      await pool.query(
        `INSERT INTO ${quoted} (${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::${quoted}, $1::jsonb)`,
        [JSON.stringify(rows.slice(i, i + BATCH))],
      );
    }
    const sequences = await pool.query<{ column_name: string; seq: string | null }>(
      `SELECT column_name, pg_get_serial_sequence($1, column_name) AS seq FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $2`,
      [quoted, table],
    );
    for (const s of sequences.rows) {
      if (s.seq) await pool.query(`SELECT setval($1, COALESCE((SELECT MAX(${assertSafe(s.column_name)}) FROM ${quoted}), 1))`, [s.seq]);
    }
    const counted = await pool.query<{ n: string }>(`SELECT count(*) AS n FROM ${quoted}`);
    if (Number(counted.rows[0].n) !== expected) {
      throw new Error(`Restore check failed for ${table}: expected ${expected} rows, found ${counted.rows[0].n}.`);
    }
  }
  return manifest;
}

import { randomBytes } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { HttpError } from '../shared/errors.js';
import { logError } from '../shared/logging.js';
import { validateFieldValues, type FieldMeta } from './fieldValidation.js';
import { applyLastModifiedStamps } from './computedFields.js';
import { newRecordId, type PostgresTable } from './postgresListingStore.js';
import { findWorkflowImageMetadataPatch, syncWorkflowImages } from '../db/workflowImages.js';
import { planWorkflowStatusChange, recordWorkflowStatusChange } from '../db/workflowStatusEvents.js';
import { refreshNormalizedRecord } from '../db/normalizeSync.js';
import type { MediaStore } from '../providers/media/mediaStore.js';
import type { ListingRecord, ListingSource, ListingStore } from './listingStore.js';

const REFRESH_STATEMENT_TIMEOUT_MS = 2000;

export interface PostgresFirstStoreOptions {
  pool: Pick<Pool, 'connect' | 'query'>;
  resolveTable: (source: ListingSource) => PostgresTable;
  /** Uploaded files go to S3 and the attachment is recorded in Postgres. Uploads fail without it. */
  media?: MediaStore | null;
  /** Reads, field metadata and anything not handled here. */
  reader: ListingStore;
  /** Tables whose records feed items, contacts and listings. Their saves refresh those tables too. */
  isItemsTable?: (table: PostgresTable) => boolean;
}

interface RecordRow {
  fields: Record<string, unknown>;
  source_created_at: Date | null;
  synced_at: Date;
}

/** Logs every change in the audit log. Postgres is the only system of record, so nothing is queued for Airtable. */
async function recordChange(
  client: PoolClient,
  c: { source: string; baseId: string; tableId: string; recordId: string; fields: unknown; typecast: boolean; op: 'create' | 'update' | 'delete' },
): Promise<void> {
  const fields = JSON.stringify(c.fields);
  await client.query(
    `INSERT INTO audit_log (source, base_id, table_id, record_id, op, fields) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [c.source, c.baseId, c.tableId, c.recordId, c.op, fields],
  );
}

function httpError(status: number, code: string, message: string): HttpError {
  return new HttpError(status, message, { service: 'postgres', code, retryable: false });
}

// Writing null clears a field: the key is dropped from the stored fields.
function applyFieldPatch(current: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const next = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete next[key];
    else next[key] = value;
  }
  return next;
}

/** Creates, updates and deletes commit to Postgres and the audit log together. */
export function createPostgresFirstListingStore(options: PostgresFirstStoreOptions): ListingStore {
  const { pool, resolveTable, reader, media, isItemsTable } = options;

  async function writableFields(
    source: ListingSource,
    recordId: string,
    baseId: string,
    tableId: string,
    fields: Record<string, unknown>,
  ): Promise<{ writable: Record<string, unknown>; meta: Map<string, FieldMeta> }> {
    // Airtable silently drops unknown fields in this app (see the unknown-field fallback), so do the same,
    // but fail closed when there is no field metadata to check against.
    const known = await pool.query<{ name: string; type: string; options: FieldMeta['options'] }>(
      'SELECT name, type, options FROM source_fields WHERE base_id = $1 AND table_id = $2',
      [baseId, tableId],
    );
    if (known.rows.length === 0) {
      throw new HttpError(503, 'Field metadata for this table is not loaded in Postgres.', {
        service: 'postgres', code: 'POSTGRES_FIELD_METADATA_MISSING', retryable: true,
      });
    }
    const names = new Set(known.rows.map((row) => row.name));
    const writable = Object.fromEntries(Object.entries(fields).filter(([name]) => names.has(name)));
    const dropped = Object.keys(fields).filter((name) => !names.has(name));
    if (dropped.length > 0) {
      console.warn(JSON.stringify({ event: 'postgres_first_unknown_fields', source, recordId, dropped }));
    }
    if (Object.keys(writable).length === 0) {
      throw httpError(422, 'POSTGRES_NO_KNOWN_FIELDS', 'None of the submitted fields exist on this table.');
    }
    return { writable, meta: new Map(known.rows.map((row) => [row.name, { type: row.type, options: row.options }])) };
  }

  // Every item has its own SKU, so no other live record in the table may use the same one (pickup groups do not share SKUs).
  async function assertSkuAllowed(
    client: PoolClient,
    baseId: string,
    tableId: string,
    recordId: string,
    patch: Record<string, unknown>,
  ): Promise<void> {
    if (!('SKU' in patch)) return;
    const raw = patch.SKU && typeof patch.SKU === 'object' ? (patch.SKU as { text?: unknown }).text : patch.SKU;
    const sku = typeof raw === 'string' || typeof raw === 'number' ? String(raw).trim() : '';
    if (!sku) return;
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sku:${baseId}:${tableId}:${sku}`]);
    const clash = await client.query(
      `SELECT record_id FROM records WHERE base_id = $1 AND table_id = $2 AND record_id <> $3 AND deleted_at IS NULL AND sku = $4 LIMIT 1`,
      [baseId, tableId, recordId, sku],
    );
    const archivedClash = clash.rows[0] ? null : await client.query(
      'SELECT record_id FROM records_archive WHERE base_id = $1 AND table_id = $2 AND record_id <> $3 AND sku = $4 LIMIT 1',
      [baseId, tableId, recordId, sku],
    );
    if (clash.rows[0] || archivedClash?.rows[0]) {
      throw httpError(422, 'POSTGRES_SKU_CONFLICT', `SKU ${sku} is already used by another record.`);
    }
  }

  function assertValid(meta: Map<string, FieldMeta>, patch: Record<string, unknown>, current: Record<string, unknown>, typecast: boolean): void {
    const issues = validateFieldValues(meta, patch, current, typecast);
    if (issues.length > 0) {
      throw httpError(422, 'POSTGRES_FIELD_VALIDATION_FAILED', issues.map((issue) => `${issue.field}: ${issue.message}`).join('; '));
    }
  }

  async function inTransaction<T>(source: ListingSource, recordId: string, work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        logError('postgres_first_rollback_failed', rollbackError, { source, recordId });
      }
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * A failed refresh never fails the save: only the refresh is undone, and db:normalize reports and repairs the drift.
   * The statement limit is below the pool's query_timeout, so a refresh stuck on a lock gives up while the save can still commit.
   */
  async function refreshReportingTables(
    client: PoolClient,
    table: PostgresTable,
    recordId: string,
    row: { fields: Record<string, unknown>; source_created_at: Date | null; deleted_at?: Date | null },
    previousFields: Record<string, unknown> | null,
  ): Promise<void> {
    if (!isItemsTable?.(table)) return;
    await client.query(`SAVEPOINT reporting_refresh; SET LOCAL statement_timeout = ${REFRESH_STATEMENT_TIMEOUT_MS}`);
    try {
      await refreshNormalizedRecord(client, table, {
        recordId,
        fields: row.fields,
        sourceCreatedAt: row.source_created_at?.toISOString() ?? null,
        deletedAt: row.deleted_at?.toISOString() ?? null,
      }, previousFields);
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT reporting_refresh');
      logError('reporting_refresh_failed', error, { recordId, tableId: table.tableId });
    }
  }

  return {
    getRecords: (source, opts) => reader.getRecords(source, opts),
    getRecordsPage: reader.getRecordsPage ? (source, opts) => reader.getRecordsPage!(source, opts) : undefined,
    getRecordsSummary: (source) => reader.getRecordsSummary(source),
    getRecord: (source, id) => reader.getRecord(source, id),
    getFieldMetadata: (source) => reader.getFieldMetadata(source),

    async uploadAttachment(source, recordId, fieldId, payload): Promise<void> {
      if (!media) {
        throw new HttpError(503, 'File uploads need MEDIA_BUCKET to be set.', { service: 'postgres', code: 'MEDIA_STORE_UNAVAILABLE', retryable: false });
      }
      const { baseId, tableId } = resolveTable(source);
      const meta = await pool.query<{ name: string; type: string }>(
        'SELECT name, type FROM source_fields WHERE base_id = $1 AND table_id = $2 AND field_id = $3',
        [baseId, tableId, fieldId],
      );
      if (meta.rows[0]?.type !== 'multipleAttachments') {
        throw httpError(400, 'POSTGRES_ATTACHMENT_FIELD_NOT_ALLOWED', 'Unsupported attachment field.');
      }
      const fieldName = meta.rows[0].name;
      const body = Buffer.from(payload.file, 'base64');
      const attachmentId = `att${randomBytes(8).toString('hex')}`;
      const safeName = payload.filename.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+/, '').slice(0, 120) || 'file';
      const key = `${tableId}/${recordId}/${fieldId}/${attachmentId}-${safeName}`;

      // Store the file before touching the record, so a failed write leaves only an unreferenced object.
      await media.put(key, body, payload.contentType);
      await inTransaction(source, recordId, async (client) => {
        const current = await client.query<RecordRow>(
          `SELECT fields, source_created_at, synced_at FROM records
           WHERE base_id = $1 AND table_id = $2 AND record_id = $3 AND deleted_at IS NULL FOR UPDATE`,
          [baseId, tableId, recordId],
        );
        if (!current.rows[0]) throw httpError(404, 'POSTGRES_RECORD_NOT_FOUND', 'Record not found.');
        const existing = current.rows[0].fields[fieldName];
        const attachment = {
          id: attachmentId,
          url: media.publicUrl(key),
          filename: payload.filename,
          type: payload.contentType,
          size: body.length,
          s3Key: key,
        };
        const next = { ...current.rows[0].fields, [fieldName]: [...(Array.isArray(existing) ? existing : []), attachment] };
        await client.query(
          `UPDATE records SET fields = $4::jsonb, synced_at = now()
           WHERE base_id = $1 AND table_id = $2 AND record_id = $3`,
          [baseId, tableId, recordId, JSON.stringify(next)],
        );
      });
    },

    async createRecord(source, fields, writeOptions): Promise<ListingRecord> {
      const { baseId, tableId } = resolveTable(source);
      const recordId = newRecordId();
      const { writable, meta } = await writableFields(source, recordId, baseId, tableId, fields);
      assertValid(meta, writable, {}, Boolean(writeOptions?.typecast));
      const at = new Date().toISOString();
      const status = planWorkflowStatusChange({}, writable, meta, writeOptions?.actor, at);

      return inTransaction(source, recordId, async (client) => {
        await assertSkuAllowed(client, baseId, tableId, recordId, writable);
        const stamped = applyLastModifiedStamps({}, writable);
        const created = await client.query<RecordRow>(
          `INSERT INTO records (base_id, table_id, record_id, fields, source_created_at, synced_at)
           VALUES ($1, $2, $3, $4::jsonb, now(), now())
           RETURNING fields, source_created_at, synced_at`,
          [baseId, tableId, recordId, JSON.stringify(applyFieldPatch({}, stamped.mirror))],
        );
        await recordChange(client, { source, baseId, tableId, recordId, fields: stamped.outbox, typecast: Boolean(writeOptions?.typecast), op: 'create' });
        await recordWorkflowStatusChange(client, { baseId, tableId, recordId, from: status.from, to: status.to, actor: writeOptions?.actor, at });
        const metadata = findWorkflowImageMetadataPatch(writable);
        if (metadata) await syncWorkflowImages(client, baseId, recordId, metadata.value);
        const row = created.rows[0];
        await refreshReportingTables(client, { baseId, tableId }, recordId, row, null);
        return { id: recordId, fields: row.fields, createdTime: (row.source_created_at ?? row.synced_at).toISOString() };
      });
    },

    async deleteRecord(source, recordId): Promise<void> {
      const { baseId, tableId } = resolveTable(source);
      await inTransaction(source, recordId, async (client) => {
        const deleted = await client.query<RecordRow & { deleted_at: Date }>(
          `UPDATE records SET deleted_at = now()
           WHERE base_id = $1 AND table_id = $2 AND record_id = $3 AND deleted_at IS NULL
           RETURNING fields, source_created_at, synced_at, deleted_at`,
          [baseId, tableId, recordId],
        );
        if (!deleted.rowCount) throw httpError(404, 'POSTGRES_RECORD_NOT_FOUND', 'Record not found.');
        await recordChange(client, { source, baseId, tableId, recordId, fields: {}, typecast: false, op: 'delete' });
        await refreshReportingTables(client, { baseId, tableId }, recordId, deleted.rows[0], deleted.rows[0].fields);
      });
    },

    async updateRecord(source, recordId, fields, writeOptions): Promise<ListingRecord> {
      const { baseId, tableId } = resolveTable(source);

      const { writable, meta } = await writableFields(source, recordId, baseId, tableId, fields);

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const current = await client.query<RecordRow>(
          `SELECT fields, source_created_at, synced_at FROM records
           WHERE base_id = $1 AND table_id = $2 AND record_id = $3 AND deleted_at IS NULL FOR UPDATE`,
          [baseId, tableId, recordId],
        );
        if (!current.rows[0]) {
          throw httpError(404, 'POSTGRES_RECORD_NOT_FOUND', 'Record not found.');
        }
        const at = new Date().toISOString();
        const status = planWorkflowStatusChange(current.rows[0].fields, writable, meta, writeOptions?.actor, at);
        const patch = { ...writable, ...status.stamp };
        assertValid(meta, patch, current.rows[0].fields, Boolean(writeOptions?.typecast));
        await assertSkuAllowed(client, baseId, tableId, recordId, patch);
        const stamped = applyLastModifiedStamps(current.rows[0].fields, patch);
        const merged = applyFieldPatch(current.rows[0].fields, stamped.mirror);
        const updated = await client.query<RecordRow>(
          `UPDATE records SET fields = $4::jsonb, synced_at = now()
           WHERE base_id = $1 AND table_id = $2 AND record_id = $3
           RETURNING fields, source_created_at, synced_at`,
          [baseId, tableId, recordId, JSON.stringify(merged)],
        );
        if (Object.keys(stamped.outbox).length > 0) {
          await recordChange(client, { source, baseId, tableId, recordId, fields: stamped.outbox, typecast: Boolean(writeOptions?.typecast), op: 'update' });
        }
        await recordWorkflowStatusChange(client, { baseId, tableId, recordId, from: status.from, to: status.to, actor: writeOptions?.actor, at });
        const metadata = findWorkflowImageMetadataPatch(writable);
        if (metadata) await syncWorkflowImages(client, baseId, recordId, metadata.value);
        const row = updated.rows[0];
        await refreshReportingTables(client, { baseId, tableId }, recordId, row, current.rows[0].fields);
        await client.query('COMMIT');
        return { id: recordId, fields: row.fields, createdTime: (row.source_created_at ?? row.synced_at).toISOString() };
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          logError('postgres_first_rollback_failed', rollbackError, { source, recordId });
        }
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

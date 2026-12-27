import { getMediaStoreFromEnv } from '../providers/media/mediaStore.js';
import { getPostgresPool } from '../db/pool.js';
import { resolveConfiguredSourceTable } from '../providers/records/sources.js';
import { createPostgresListingStore } from './postgresListingStore.js';
import { createPostgresFirstListingStore } from './postgresFirstListingStore.js';
import { createPostgresReadListingStore } from './postgresReadListingStore.js';
import type {
  ListingAttachmentPayload,
  ListingAttachmentSource,
  ListingMetadataSource,
  ListingReadOptions,
  ListingSource,
  ListingStore,
  ListingWriteOptions,
  ListingWriteSource,
} from './listingStore.js';

export type {
  ConfiguredAttachmentSource,
  ConfiguredMetadataSource,
  ConfiguredRecordsSource,
  ConfiguredRecordsSubset,
  ConfiguredRecordsSummary,
  ConfiguredWriteSource,
} from '../providers/records/sources.js';
export type { ListingStore } from './listingStore.js';

let postgresStore: ListingStore | undefined;

// Postgres reads take milliseconds, and a per-instance cache would serve stale rows after a write handled by another instance.
const READ_CACHE_TTL_MS = {} as const;

/** Postgres is the only system of record: reads and writes go to Postgres. A failed read is retried once. */
function getPostgresStore(): ListingStore {
  if (postgresStore) return postgresStore;
  const lazyPool = {
    query: ((...args: unknown[]) => (getPostgresPool().query as (...a: unknown[]) => unknown)(...args)) as never,
    connect: (() => getPostgresPool().connect()) as never,
  };
  const postgres = createPostgresListingStore({ pool: lazyPool });
  postgresStore = createPostgresReadListingStore({
    reader: postgres,
    fallback: postgres,
    writer: createPostgresFirstListingStore({
      pool: lazyPool,
      resolveTable: resolveConfiguredSourceTable,
      reader: postgres,
      media: getMediaStoreFromEnv(),
      isItemsTable: (table) => {
        const listings = resolveConfiguredSourceTable('used-gear-workflow');
        return table.baseId === listings.baseId && table.tableId === listings.tableId;
      },
    }),
    cacheTtlMs: READ_CACHE_TTL_MS,
  });
  return postgresStore;
}

// Every source is stored in Postgres; the source only picks the table, inside the store.
export const getListingStore: (source: ListingSource) => ListingStore = () => getPostgresStore();

export const getConfiguredRecords = (source: ListingSource, options?: ListingReadOptions) =>
  getListingStore(source).getRecords(source, options);
export const getConfiguredRecordsSummary = (source: ListingSource) =>
  getListingStore(source).getRecordsSummary(source);
export const getConfiguredRecord = (source: ListingSource, recordId: string) =>
  getListingStore(source).getRecord(source, recordId);
export const createConfiguredRecord = (source: ListingWriteSource, fields: Record<string, unknown>, options?: ListingWriteOptions) =>
  getListingStore(source).createRecord(source, fields, options);
export const updateConfiguredRecord = (source: ListingWriteSource, recordId: string, fields: Record<string, unknown>, options?: ListingWriteOptions) =>
  getListingStore(source).updateRecord(source, recordId, fields, options);
export const deleteConfiguredRecord = (source: ListingWriteSource, recordId: string) =>
  getListingStore(source).deleteRecord(source, recordId);
export const getConfiguredFieldMetadata = (source: ListingMetadataSource) =>
  getListingStore(source).getFieldMetadata(source);
export const uploadConfiguredAttachment = (source: ListingAttachmentSource, recordId: string, fieldId: string, payload: ListingAttachmentPayload) =>
  getListingStore(source).uploadAttachment(source, recordId, fieldId, payload);

import {
  createConfiguredRecord,
  deleteConfiguredRecord,
  getConfiguredFieldMetadata,
  getConfiguredRecord,
  getConfiguredRecords,
  getConfiguredRecordsSummary,
  updateConfiguredRecord,
  uploadConfiguredAttachment,
} from '../providers/airtable/sources.js';
import { hasIncludedItems, INCLUDED_ITEM_READ_FIELDS } from '../shared/includedItems.js';
import type { ListingReadOptions, ListingSource, ListingStore } from './listingStore.js';

/** Airtable has no "includes" query; filter after reading, loading the fields the rule needs. */
async function getRecordsWithIncludes(source: ListingSource, read: ListingReadOptions = {}) {
  const { includes, ...rest } = read;
  if (!includes || includes.length === 0) return getConfiguredRecords(source, rest);
  const fields = rest.fields ? Array.from(new Set([...rest.fields, ...INCLUDED_ITEM_READ_FIELDS])) : undefined;
  const records = await getConfiguredRecords(source, { ...rest, fields });
  return records.filter((record) => hasIncludedItems(record.fields, includes));
}

export const airtableListingStore: ListingStore = {
  getRecords: getRecordsWithIncludes,
  getRecordsSummary: getConfiguredRecordsSummary,
  getRecord: getConfiguredRecord,
  createRecord: createConfiguredRecord,
  updateRecord: updateConfiguredRecord,
  deleteRecord: deleteConfiguredRecord,
  getFieldMetadata: getConfiguredFieldMetadata,
  uploadAttachment: uploadConfiguredAttachment,
};

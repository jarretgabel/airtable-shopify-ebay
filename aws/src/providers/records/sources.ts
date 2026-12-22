import { HttpError } from '../../shared/errors.js';
import {
  getRecords,
  getTableMetadata,
  type AirtableRecord,
  updateRecord,
} from '../airtable/client.js';
import { parseAirtableReferenceCandidates } from './reference.js';
import {
  USED_GEAR_ARRIVAL_STAGE_STATUS_VALUES,
  USED_GEAR_PARKING_LOT_STATUS_VALUES,
  USED_GEAR_PENDING_REVIEW_STATUS_VALUES,
  USED_GEAR_PROGRESS_STATUS_VALUES,
  USED_GEAR_TRASH_REVIEW_STATUS_VALUES,
} from '../../shared/contracts/usedGearWorkflowSubsets.js';
import { USED_GEAR_POST_PUBLISH_FIELDS, USED_GEAR_POST_PUBLISH_STATUSES } from '../../shared/contracts/usedGearPostPublish.js';

// Used by the maintenance scripts that still read and update Airtable directly; the app itself runs on Postgres.
export const airtableSourceDependencies = {
  getRecords,
  getTableMetadata,
  updateRecord,
};

export type ConfiguredRecordsSource =
  | 'users'
  | 'user-guide'
  | 'inventory-directory'
  | 'used-gear-workflow'
  | 'approval-ebay'
  | 'approval-shopify'
  | 'approval-combined'
  | 'shopify-vendors'
  | 'workflow-image-roles';
export type ConfiguredWriteSource = ConfiguredRecordsSource;
export type ConfiguredMetadataSource = 'inventory-directory' | 'used-gear-workflow';
export type ConfiguredAttachmentSource = 'inventory-directory' | 'used-gear-workflow';
export type ConfiguredRecordsSubset = 'ready-for-publishing' | 'listings-page' | 'post-publish' | 'workflow-progress' | 'parking-lot-arrival' | 'pending-review' | 'parking-lot' | 'trash-review';

interface ConfiguredReadOptions {
  fields?: string[];
  filterByFormula?: string;
  subset?: ConfiguredRecordsSubset;
  maxRecords?: number;
  searchQuery?: string;
  searchFields?: string[];
}

const LISTINGS_PAGE_MAX_RECORDS = 200;
const UNKNOWN_FIELD_CACHE_TTL_MS = 10 * 60 * 1000;
const SEARCH_FIELD_METADATA_CACHE_TTL_MS = 10 * 60 * 1000;

interface UnknownFieldCacheEntry {
  expiresAt: number;
  fields: Set<string>;
}

interface SearchFieldMetadataCacheEntry {
  expiresAt: number;
  fieldLookup: Map<string, string>;
}

const unknownFieldNameCache = new Map<string, UnknownFieldCacheEntry>();
const searchFieldMetadataCache = new Map<string, SearchFieldMetadataCacheEntry>();

export function clearAirtableSourceCaches(): void {
  unknownFieldNameCache.clear();
  searchFieldMetadataCache.clear();
}

const READY_FOR_PUBLISHING_STATUSES = ['Awaiting Pre-Listing Review'];
const LISTINGS_PAGE_STATUSES = [
  'Awaiting Pre-Listing Review',
  'Listed, Shopify',
  'Listed, eBay',
  'Stale Listing, Shopify',
  'Stale Listing, eBay',
];

const USED_GEAR_SUBSETS: ReadonlySet<ConfiguredRecordsSubset> = new Set([
  'post-publish', 'workflow-progress', 'parking-lot-arrival', 'pending-review', 'parking-lot', 'trash-review',
]);

function subsetNotAllowed(subset: ConfiguredRecordsSubset): HttpError {
  const allowedSource = USED_GEAR_SUBSETS.has(subset) ? 'used-gear-workflow' : 'approval-combined';
  return new HttpError(400, `${subset} subset is only supported for ${allowedSource}.`, {
    service: 'records',
    code: 'RECORDS_SUBSET_NOT_ALLOWED',
    retryable: false,
  });
}

/** Workflow Status values a subset selects, or undefined when no subset is requested. Shared by every storage backend. */
export function resolveSubsetStatuses(
  source: ConfiguredRecordsSource,
  subset: ConfiguredRecordsSubset | undefined,
): string[] | undefined {
  if (!subset) return undefined;

  if (subset === 'post-publish') {
    if (source !== 'used-gear-workflow') throw subsetNotAllowed(subset);
    return [...USED_GEAR_POST_PUBLISH_STATUSES];
  }

  if (subset === 'workflow-progress') {
    if (source !== 'used-gear-workflow') throw subsetNotAllowed(subset);
    return [...USED_GEAR_PROGRESS_STATUS_VALUES];
  }

  if (subset === 'pending-review') {
    if (source !== 'used-gear-workflow') throw subsetNotAllowed(subset);
    return [...USED_GEAR_PENDING_REVIEW_STATUS_VALUES];
  }

  if (subset === 'parking-lot') {
    if (source !== 'used-gear-workflow') throw subsetNotAllowed(subset);
    return [...USED_GEAR_PARKING_LOT_STATUS_VALUES];
  }

  if (subset === 'trash-review') {
    if (source !== 'used-gear-workflow') throw subsetNotAllowed(subset);
    return [...USED_GEAR_TRASH_REVIEW_STATUS_VALUES];
  }

  if (subset === 'parking-lot-arrival') {
    if (source !== 'used-gear-workflow') throw subsetNotAllowed(subset);
    return [...USED_GEAR_ARRIVAL_STAGE_STATUS_VALUES];
  }

  if (subset === 'ready-for-publishing') {
    if (source !== 'approval-combined') throw subsetNotAllowed(subset);
    return [...READY_FOR_PUBLISHING_STATUSES];
  }

  if (subset === 'listings-page') {
    if (source !== 'approval-combined') throw subsetNotAllowed(subset);
    return [...LISTINGS_PAGE_STATUSES];
  }

  return undefined;
}

function resolveSubsetFilterByFormula(
  source: ConfiguredRecordsSource,
  subset: ConfiguredRecordsSubset | undefined,
): string | undefined {
  const statuses = resolveSubsetStatuses(source, subset);
  if (!statuses) return undefined;

  const clauses = statuses.map((status) => `{Workflow Status}='${status}'`);
  return clauses.length === 1 ? clauses[0] : `OR(${clauses.join(', ')})`;
}

function mergeFilterByFormula(
  baseFilter: string | undefined,
  subsetFilter: string | undefined,
): string | undefined {
  const normalizedBase = baseFilter?.trim();
  const normalizedSubset = subsetFilter?.trim();

  if (normalizedBase && normalizedSubset) {
    return `AND(${normalizedBase}, ${normalizedSubset})`;
  }

  return normalizedBase || normalizedSubset;
}

function escapeAirtableStringLiteral(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
}

function normalizeSearchFieldName(fieldName: string): string {
  return fieldName.replace(/}/g, '\\}').trim();
}

function resolveSearchFilterByFormula(searchQuery: string | undefined, searchFields: string[] | undefined): string | undefined {
  const normalizedQuery = searchQuery?.trim().toLowerCase() ?? '';
  if (!normalizedQuery) {
    return undefined;
  }

  const fields = (searchFields ?? [])
    .map((fieldName) => normalizeSearchFieldName(fieldName))
    .filter((fieldName) => fieldName.length > 0);

  if (fields.length === 0) {
    return undefined;
  }

  const escapedQuery = escapeAirtableStringLiteral(normalizedQuery);
  const clauses = fields.map((fieldName) => `SEARCH("${escapedQuery}", LOWER({${fieldName}}&"")) > 0`);
  return `OR(${clauses.join(',')})`;
}

function normalizeRequestedFields(fields?: string[]): string[] | undefined {
  const normalized = fields
    ?.map((value) => value.trim())
    .filter((value) => value.length > 0);

  if (!normalized || normalized.length === 0) {
    return undefined;
  }

  return Array.from(new Set(normalized));
}

function buildUnknownFieldCacheKey(baseId: string, tableName: string, viewId: string | undefined): string {
  return `${baseId}::${tableName}::${viewId ?? ''}`;
}

function buildSearchFieldMetadataCacheKey(baseId: string, tableName: string): string {
  return `${baseId}::${tableName}`;
}

function normalizeSearchFieldLookupKey(fieldName: string): string {
  return fieldName
    .trim()
    .replace(/[_\s]+/g, ' ')
    .toLowerCase();
}

function getCachedSearchFieldLookup(cacheKey: string): Map<string, string> | null {
  const entry = searchFieldMetadataCache.get(cacheKey);
  if (!entry) {
    return null;
  }

  if (entry.expiresAt <= Date.now()) {
    searchFieldMetadataCache.delete(cacheKey);
    return null;
  }

  return entry.fieldLookup;
}

async function getSearchFieldLookup(baseId: string, tableName: string): Promise<Map<string, string>> {
  const cacheKey = buildSearchFieldMetadataCacheKey(baseId, tableName);
  const cached = getCachedSearchFieldLookup(cacheKey);
  if (cached) {
    return cached;
  }

  const metadataFields = await airtableSourceDependencies.getTableMetadata(baseId, tableName);
  const fieldLookup = new Map<string, string>();
  for (const field of metadataFields) {
    const normalizedName = normalizeSearchFieldLookupKey(field.name);
    if (normalizedName && !fieldLookup.has(normalizedName)) {
      fieldLookup.set(normalizedName, field.name);
    }
  }

  searchFieldMetadataCache.set(cacheKey, {
    fieldLookup,
    expiresAt: Date.now() + SEARCH_FIELD_METADATA_CACHE_TTL_MS,
  });

  return fieldLookup;
}

async function resolveSearchFieldsAgainstMetadata(
  baseId: string,
  tableName: string,
  searchFields: string[] | undefined,
): Promise<string[] | undefined> {
  const requestedFields = normalizeRequestedFields(searchFields);
  if (!requestedFields || requestedFields.length === 0) {
    return undefined;
  }

  try {
    const fieldLookup = await getSearchFieldLookup(baseId, tableName);
    const resolvedFields: string[] = [];
    const seen = new Set<string>();

    for (const requestedField of requestedFields) {
      const canonicalFieldName = fieldLookup.get(normalizeSearchFieldLookupKey(requestedField));
      if (!canonicalFieldName || seen.has(canonicalFieldName)) {
        continue;
      }

      seen.add(canonicalFieldName);
      resolvedFields.push(canonicalFieldName);
    }

    return resolvedFields.length > 0 ? resolvedFields : undefined;
  } catch {
    // Preserve search when metadata is unavailable; unknown fields are stripped by runtime fallback.
    return requestedFields;
  }
}

function stripUnknownSearchFields(
  searchFields: string[] | undefined,
  unknownFields: string[],
): string[] | undefined {
  if (!searchFields || searchFields.length === 0 || unknownFields.length === 0) {
    return searchFields;
  }

  const unknownLookup = new Set(unknownFields.map((value) => normalizeSearchFieldLookupKey(value)));
  const nextFields = searchFields.filter((fieldName) => !unknownLookup.has(normalizeSearchFieldLookupKey(fieldName)));
  return nextFields.length > 0 ? nextFields : undefined;
}

async function getConfiguredRecordsWithSearchFallback(
  baseId: string,
  tableName: string,
  viewId: string | undefined,
  baseReadOptions: ConfiguredReadOptions,
  subsetFilterByFormula: string | undefined,
): Promise<AirtableRecord[]> {
  let resolvedSearchFields = await resolveSearchFieldsAgainstMetadata(
    baseId,
    tableName,
    baseReadOptions.searchFields,
  );

  while (true) {
    const searchFilterByFormula = resolveSearchFilterByFormula(baseReadOptions.searchQuery, resolvedSearchFields);
    const mergedFilterByFormula = mergeFilterByFormula(
      mergeFilterByFormula(baseReadOptions.filterByFormula, subsetFilterByFormula),
      searchFilterByFormula,
    );

    try {
      return await getRecordsWithUnknownFieldFallback(
        baseId,
        tableName,
        viewId,
        {
          ...baseReadOptions,
          filterByFormula: mergedFilterByFormula || undefined,
        },
      );
    } catch (error) {
      const unknownFields = getUnknownFieldNames(error);
      if (unknownFields.length === 0 || !resolvedSearchFields || resolvedSearchFields.length === 0) {
        throw error;
      }

      const nextSearchFields = stripUnknownSearchFields(resolvedSearchFields, unknownFields);
      if (!nextSearchFields || nextSearchFields.length === resolvedSearchFields.length) {
        throw error;
      }

      resolvedSearchFields = nextSearchFields;
    }
  }
}

function getCachedUnknownFields(cacheKey: string): Set<string> | null {
  const entry = unknownFieldNameCache.get(cacheKey);
  if (!entry) {
    return null;
  }

  if (entry.expiresAt <= Date.now()) {
    unknownFieldNameCache.delete(cacheKey);
    return null;
  }

  return entry.fields;
}

function rememberUnknownFields(cacheKey: string, fieldNames: string[]): void {
  if (fieldNames.length === 0) {
    return;
  }

  const existing = getCachedUnknownFields(cacheKey);
  const next = new Set(existing ?? []);
  for (const fieldName of fieldNames) {
    if (fieldName.trim()) {
      next.add(fieldName);
    }
  }

  unknownFieldNameCache.set(cacheKey, {
    fields: next,
    expiresAt: Date.now() + UNKNOWN_FIELD_CACHE_TTL_MS,
  });
}

function stripUnknownFields(fields: string[] | undefined, unknownFields: Set<string> | null): string[] | undefined {
  if (!fields || fields.length === 0 || !unknownFields || unknownFields.size === 0) {
    return fields;
  }

  const filtered = fields.filter((fieldName) => !unknownFields.has(fieldName));
  return filtered.length > 0 ? filtered : undefined;
}

function stripUnknownFieldValues(
  fields: Record<string, unknown>,
  unknownFields: Set<string> | null,
): Record<string, unknown> {
  if (!unknownFields || unknownFields.size === 0) {
    return { ...fields };
  }

  return Object.fromEntries(
    Object.entries(fields).filter(([fieldName]) => !unknownFields.has(fieldName)),
  );
}

function getUnknownFieldNames(error: unknown): string[] {
  if (!(error instanceof HttpError)) {
    return [];
  }

  if (error.statusCode !== 400 && error.statusCode !== 422) {
    return [];
  }

  const message = error.message || '';
  if (!/Unknown field name/i.test(message)) {
    return [];
  }

  const quotedMatches = Array.from(message.matchAll(/['"]([^'"]+)['"]/g))
    .map((match) => match[1]?.trim())
    .filter((value): value is string => Boolean(value));
  if (quotedMatches.length > 0) {
    return Array.from(new Set(quotedMatches));
  }

  const suffixMatch = message.match(/Unknown field names?:\s*(.+)$/i);
  if (!suffixMatch?.[1]) {
    return [];
  }

  return Array.from(new Set(
    suffixMatch[1]
      .split(',')
      .map((value) => value.trim().replace(/^['"]|['"]$/g, ''))
      .filter((value) => value.length > 0),
  ));
}

function assertNoUnknownShopifyPrices(fields: Record<string, unknown>, unknownFields: Set<string> | null): void {
  const unknownPrices = Object.keys(fields).filter((fieldName) => (
    unknownFields?.has(fieldName)
    && /^shopify(?:rest)?(?:variant1)?price$/.test(fieldName.toLowerCase().replace(/[^a-z0-9]/g, ''))
  ));
  if (unknownPrices.length > 0) {
    throw new HttpError(422, `Unknown field name: ${unknownPrices.map((fieldName) => `"${fieldName}"`).join(', ')}`, {
      service: 'records',
      code: 'RECORDS_UNKNOWN_PRICE_FIELD',
      retryable: false,
    });
  }
}

async function updateRecordWithUnknownFieldFallback(
  baseId: string,
  tableName: string,
  recordId: string,
  fields: Record<string, unknown>,
  options: { typecast?: boolean },
): Promise<AirtableRecord> {
  const cacheKey = buildUnknownFieldCacheKey(baseId, tableName, undefined);
  const cachedUnknownFields = getCachedUnknownFields(cacheKey);
  assertNoUnknownShopifyPrices(fields, cachedUnknownFields);
  let writableFields = stripUnknownFieldValues(fields, cachedUnknownFields);

  while (Object.keys(writableFields).length > 0) {
    try {
      return await airtableSourceDependencies.updateRecord(baseId, tableName, recordId, writableFields, options);
    } catch (error) {
      const unknownFields = getUnknownFieldNames(error);
      if (unknownFields.length === 0) {
        throw error;
      }

      rememberUnknownFields(cacheKey, unknownFields);
      assertNoUnknownShopifyPrices(writableFields, new Set(unknownFields));
      const nextFields = stripUnknownFieldValues(writableFields, new Set(unknownFields));
      if (Object.keys(nextFields).length === Object.keys(writableFields).length) {
        throw error;
      }
      writableFields = nextFields;
    }
  }

  return airtableSourceDependencies.updateRecord(baseId, tableName, recordId, fields, options);
}

async function getRecordsWithUnknownFieldFallback(
  baseId: string,
  tableName: string,
  viewId: string | undefined,
  options: ConfiguredReadOptions,
): Promise<AirtableRecord[]> {
  const cacheKey = buildUnknownFieldCacheKey(baseId, tableName, viewId);
  const baseOptions: ConfiguredReadOptions = {
    filterByFormula: options.filterByFormula,
    maxRecords: options.maxRecords,
  };
  let fields = stripUnknownFields(
    normalizeRequestedFields(options.fields),
    getCachedUnknownFields(cacheKey),
  );

  while (true) {
    try {
      return await airtableSourceDependencies.getRecords(baseId, tableName, viewId, {
        ...baseOptions,
        ...(fields ? { fields } : {}),
      });
    } catch (error) {
      const unknownFields = getUnknownFieldNames(error);
      if (unknownFields.length === 0 || !fields || fields.length === 0) {
        throw error;
      }

      rememberUnknownFields(cacheKey, unknownFields);

      const unknownFieldSet = new Set(unknownFields);
      const nextFields = fields.filter((fieldName) => !unknownFieldSet.has(fieldName));
      if (nextFields.length === fields.length) {
        throw error;
      }

      fields = nextFields.length > 0 ? nextFields : undefined;
    }
  }
}

export interface ConfiguredRecordsSummary {
  total: number;
  approved: number;
  pending: number;
}

export function getApprovedFieldCandidates(source: ConfiguredRecordsSource): string[] {
  if (source === 'approval-shopify') {
    return ['Shopify Approved', 'Approved'];
  }

  if (source === 'approval-combined') {
    return ['Approved', 'Shopify Approved', 'eBay Approved'];
  }

  return ['Approved', 'eBay Approved', 'Shopify Approved'];
}

function getApprovedFieldValue(record: AirtableRecord, source: ConfiguredRecordsSource): unknown {
  for (const fieldName of getApprovedFieldCandidates(source)) {
    if (fieldName in record.fields) {
      return record.fields[fieldName];
    }
  }

  return undefined;
}

function isApprovedValue(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'approved';
  }

  return false;
}

/**
 * Reads the first set env var, trying generic RECORDS_* names before the legacy AIRTABLE_* names
 * they replace, so a deployment can adopt the new names without an env var rename happening first.
 */
function readTableEnv(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

const DEFAULT_USERS_TABLE_NAME = 'j2Gt9USORo6Vi5';
const DEFAULT_USER_GUIDE_TABLE_NAME = 'tblquB9pdwSRXsI7c';
const DEFAULT_APPROVAL_TABLE_REFERENCE = '3yTb0JkzUMFNnS/viw21kEduXKNub4Vn';
const DEFAULT_COMBINED_LISTINGS_TABLE_NAME = 'tbl0K0nFQL64jQMx8';
const DEFAULT_SHOPIFY_VENDORS_TABLE_REFERENCE = 'apprsAm2FOohEmL2u/tblF0B5TUhy20hJCv/viwx2RONDo3Ii85Gl';
const DEFAULT_SHOPIFY_VENDORS_TABLE_NAME = 'tblF0B5TUhy20hJCv';
const DEFAULT_WORKFLOW_IMAGE_ROLES_TABLE_REFERENCE = 'apprsAm2FOohEmL2u/tblkoqoSKypAaZRZe/viwyknqgRdLfWEpjn';
const DEFAULT_WORKFLOW_IMAGE_ROLES_TABLE_NAME = 'tblkoqoSKypAaZRZe';

function resolveUsersSource(): { reference?: string; tableName: string } {
  const tableReference = readTableEnv('RECORDS_USERS_TABLE_REF', 'AIRTABLE_USERS_TABLE_REF');
  const tableName = readTableEnv('RECORDS_USERS_TABLE_NAME', 'AIRTABLE_USERS_TABLE_NAME') || DEFAULT_USERS_TABLE_NAME;

  if (tableReference && !tableReference.includes('/')) {
    return { tableName: tableReference };
  }

  return {
    reference: tableReference,
    tableName,
  };
}

function getSourceDefinition(source: ConfiguredRecordsSource): { reference?: string; tableName: string } {
  if (source === 'user-guide') {
    return {
      reference: readTableEnv(
        'RECORDS_USER_GUIDE_TABLE_REF', 'VITE_RECORDS_USER_GUIDE_TABLE_REF',
        'AIRTABLE_USER_GUIDE_TABLE_REF', 'VITE_AIRTABLE_USER_GUIDE_TABLE_REF',
      ),
      tableName: readTableEnv(
        'RECORDS_USER_GUIDE_TABLE_NAME', 'VITE_RECORDS_USER_GUIDE_TABLE_NAME',
        'AIRTABLE_USER_GUIDE_TABLE_NAME', 'VITE_AIRTABLE_USER_GUIDE_TABLE_NAME',
      ) || DEFAULT_USER_GUIDE_TABLE_NAME,
    };
  }

  if (source === 'users') {
    return resolveUsersSource();
  }

  if (source === 'approval-ebay') {
    return {
      reference: readTableEnv('RECORDS_APPROVAL_TABLE_REF', 'AIRTABLE_APPROVAL_TABLE_REF') || DEFAULT_APPROVAL_TABLE_REFERENCE,
      tableName:
        readTableEnv('RECORDS_APPROVAL_TABLE_NAME', 'AIRTABLE_APPROVAL_TABLE_NAME')
        || readTableEnv('RECORDS_TABLE_NAME', 'AIRTABLE_TABLE_NAME')
        || '',
    };
  }

  if (source === 'approval-shopify') {
    return {
      reference: readTableEnv('RECORDS_SHOPIFY_APPROVAL_TABLE_REF', 'AIRTABLE_SHOPIFY_APPROVAL_TABLE_REF'),
      tableName: readTableEnv('RECORDS_SHOPIFY_APPROVAL_TABLE_NAME', 'AIRTABLE_SHOPIFY_APPROVAL_TABLE_NAME') || '',
    };
  }

  if (source === 'approval-combined') {
    return {
      reference: readTableEnv('RECORDS_COMBINED_LISTINGS_TABLE_REF', 'AIRTABLE_COMBINED_LISTINGS_TABLE_REF'),
      tableName: readTableEnv('RECORDS_COMBINED_LISTINGS_TABLE_NAME', 'AIRTABLE_COMBINED_LISTINGS_TABLE_NAME') || DEFAULT_COMBINED_LISTINGS_TABLE_NAME,
    };
  }

  if (source === 'shopify-vendors') {
    return {
      reference: readTableEnv('RECORDS_SHOPIFY_VENDORS_TABLE_REF', 'AIRTABLE_SHOPIFY_VENDORS_TABLE_REF') || DEFAULT_SHOPIFY_VENDORS_TABLE_REFERENCE,
      tableName: readTableEnv('RECORDS_SHOPIFY_VENDORS_TABLE_NAME', 'AIRTABLE_SHOPIFY_VENDORS_TABLE_NAME') || DEFAULT_SHOPIFY_VENDORS_TABLE_NAME,
    };
  }

  if (source === 'workflow-image-roles') {
    return {
      reference:
        readTableEnv(
          'RECORDS_WORKFLOW_IMAGE_ROLES_TABLE_REF', 'VITE_RECORDS_WORKFLOW_IMAGE_ROLES_TABLE_REF',
          'AIRTABLE_WORKFLOW_IMAGE_ROLES_TABLE_REF', 'VITE_AIRTABLE_WORKFLOW_IMAGE_ROLES_TABLE_REF',
        )
        || DEFAULT_WORKFLOW_IMAGE_ROLES_TABLE_REFERENCE,
      tableName:
        readTableEnv(
          'RECORDS_WORKFLOW_IMAGE_ROLES_TABLE_NAME', 'VITE_RECORDS_WORKFLOW_IMAGE_ROLES_TABLE_NAME',
          'AIRTABLE_WORKFLOW_IMAGE_ROLES_TABLE_NAME', 'VITE_AIRTABLE_WORKFLOW_IMAGE_ROLES_TABLE_NAME',
        )
        || DEFAULT_WORKFLOW_IMAGE_ROLES_TABLE_NAME,
    };
  }

  if (source === 'used-gear-workflow') {
    return {
      reference: readTableEnv('RECORDS_COMBINED_LISTINGS_TABLE_REF', 'AIRTABLE_COMBINED_LISTINGS_TABLE_REF'),
      tableName: readTableEnv('RECORDS_COMBINED_LISTINGS_TABLE_NAME', 'AIRTABLE_COMBINED_LISTINGS_TABLE_NAME') || DEFAULT_COMBINED_LISTINGS_TABLE_NAME,
    };
  }

  return {
    reference: readTableEnv('RECORDS_COMBINED_LISTINGS_TABLE_REF', 'AIRTABLE_COMBINED_LISTINGS_TABLE_REF'),
    tableName: readTableEnv('RECORDS_COMBINED_LISTINGS_TABLE_NAME', 'AIRTABLE_COMBINED_LISTINGS_TABLE_NAME') || DEFAULT_COMBINED_LISTINGS_TABLE_NAME,
  };
}

function getWriteSourceDefinition(source: ConfiguredWriteSource): { reference?: string; tableName: string } {
  return getSourceDefinition(source);
}

/** Physical base and table behind a source. Several sources share one table, so storage keys on this, not on the source. */
export function resolveConfiguredSourceTable(source: ConfiguredRecordsSource): { baseId: string; tableId: string } {
  const { baseId, tableId } = getMetadataSourceDefinition(source);
  return { baseId, tableId: tableId.startsWith('tbl') ? tableId : `tbl${tableId}` };
}

function getMetadataSourceDefinition(source: ConfiguredRecordsSource): { baseId: string; tableId: string } {

  const definition = getSourceDefinition(source);

  if (!definition.reference) {
    return {
      baseId: readTableEnv('RECORDS_BASE_ID', 'AIRTABLE_BASE_ID') || '',
      tableId: definition.tableName,
    };
  }

  const candidates = parseAirtableReferenceCandidates(
    definition.reference,
    definition.tableName,
    readTableEnv('RECORDS_BASE_ID', 'AIRTABLE_BASE_ID') || '',
  );
  const [candidate] = candidates;

  if (!candidate) {
    throw new Error(`Unsupported Airtable metadata source ${source}.`);
  }

  return {
    baseId: candidate.baseId,
    tableId: candidate.tableName,
  };
}

function isRetryableReferenceError(error: unknown): boolean {
  return error instanceof HttpError
    && (error.statusCode === 401 || error.statusCode === 403 || error.statusCode === 404);
}

export async function getConfiguredRecords(
  source: ConfiguredRecordsSource,
  options: ConfiguredReadOptions = {},
): Promise<AirtableRecord[]> {
  const definition = getSourceDefinition(source);
  const subsetFilterByFormula = resolveSubsetFilterByFormula(source, options.subset);
  const baseReadOptions: ConfiguredReadOptions = {
    ...options,
    fields: options.fields ?? (options.subset === 'post-publish' ? [...USED_GEAR_POST_PUBLISH_FIELDS] : undefined),
    maxRecords: options.maxRecords ?? (options.subset === 'listings-page' ? LISTINGS_PAGE_MAX_RECORDS : undefined),
  };

  if (!definition.reference) {
    return getConfiguredRecordsWithSearchFallback(
      readTableEnv('RECORDS_BASE_ID', 'AIRTABLE_BASE_ID') || '',
      definition.tableName,
      undefined,
      baseReadOptions,
      subsetFilterByFormula,
    );
  }

  const candidates = parseAirtableReferenceCandidates(
    definition.reference,
    definition.tableName,
    readTableEnv('RECORDS_BASE_ID', 'AIRTABLE_BASE_ID') || '',
  );

  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      return await getConfiguredRecordsWithSearchFallback(
        candidate.baseId,
        candidate.tableName,
        candidate.viewId,
        baseReadOptions,
        subsetFilterByFormula,
      );
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError ?? new Error(`Unable to resolve Airtable source ${source}.`);
}

export function summarizeConfiguredRecords(
  source: ConfiguredRecordsSource,
  records: AirtableRecord[],
): ConfiguredRecordsSummary {
  const approved = records.reduce((count, record) => {
    const approvedValue = getApprovedFieldValue(record, source);
    return count + (isApprovedValue(approvedValue) ? 1 : 0);
  }, 0);

  return {
    total: records.length,
    approved,
    pending: Math.max(0, records.length - approved),
  };
}

export async function updateConfiguredRecord(
  source: ConfiguredWriteSource,
  recordId: string,
  fields: Record<string, unknown>,
  options: { typecast?: boolean } = {},
): Promise<AirtableRecord> {
  const definition = getWriteSourceDefinition(source);

  if (!definition.reference) {
    const updatedRecord = await updateRecordWithUnknownFieldFallback(
      readTableEnv('RECORDS_BASE_ID', 'AIRTABLE_BASE_ID') || '',
      definition.tableName,
      recordId,
      fields,
      options,
    );
    return updatedRecord;
  }

  const candidates = parseAirtableReferenceCandidates(
    definition.reference,
    definition.tableName,
    readTableEnv('RECORDS_BASE_ID', 'AIRTABLE_BASE_ID') || '',
  );

  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      const updatedRecord = await updateRecordWithUnknownFieldFallback(
        candidate.baseId,
        candidate.tableName,
        recordId,
        fields,
        options,
      );
        return updatedRecord;
    } catch (error) {
      lastError = error;
      if (!isRetryableReferenceError(error)) {
        throw error;
      }
    }
  }

  throw lastError ?? new Error(`Unable to update Airtable record for source ${source}.`);
}

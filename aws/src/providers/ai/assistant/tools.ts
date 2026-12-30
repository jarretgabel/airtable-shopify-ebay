import {
  getCombinedListingsRequiredFieldNames,
  getRecordFieldText,
  isCombinedRecordAlreadyListed,
  isCombinedRecordReadyForPublishing,
  isCombinedRecordVisibleOnListingsPage,
  normalizeCombinedWorkflowStatus,
  type CombinedListingsRequiredFieldNames,
} from '../../../shared/combinedListingsReadiness.js';
import { getMissingRequiredFieldNames } from '../../../shared/requiredFieldStatus.js';
import { getListingReviewIssues } from '../../../shared/contracts/listingReview.js';
import { APPROVAL_QUEUE_FIELDS } from '../../../shared/approvalQueueFields.js';
import { logError } from '../../../shared/logging.js';
import { getPostgresPool } from '../../../db/pool.js';
import { getContactDetail, listContacts } from '../../../db/crm.js';
import { getSellerHistory } from '../../../db/sellerHistory.js';
import { getFinanceSummary } from '../../../db/finance.js';
import { getBuyersSummary } from '../../../db/buyers.js';
import { getReportsSummary } from '../../../db/reports.js';
import { getSeoSummary, queryPagesForAssistant } from '../../../db/seo.js';
import { ISSUE_KINDS, ISSUE_PRIORITIES, ISSUE_SITES, ISSUE_STATUSES, createIssue, getIssue, listIssues, type IssueKind, type IssuePriority, type IssueStatus } from '../../../db/issues.js';
import { SEO_SITE_IDS, SEO_SITES } from '../../../seo/sites.js';
import { getConfiguredRecord, getConfiguredRecords } from '../../../store/index.js';
import type { AirtableRecord } from '../../airtable/client.js';
import { INTAKE_DRAFT_FIELDS, PHOTOS_DRAFT_FIELDS, TESTING_DRAFT_FIELDS, type AssistantDraft, type DraftKind } from '../../../shared/contracts/intakeDraft.js';
import { buildDraft } from './intake.js';
import { STATUS_CHANGE_TOOL, canChangeStatus, proposeStatusChange } from './statusChange.js';
import { ISSUE_UPDATE_TOOL, proposeIssueUpdate } from './issueUpdate.js';
import type { AssistantIssueUpdate } from '../../../shared/contracts/issueUpdate.js';
import type { AssistantStatusChange } from '../../../shared/contracts/usedGearWorkflowStatuses.js';
import { searchAllKnowledge } from './knowledge.js';
import { FEATURE_SEARCH_FIELDS, INCLUDED_ITEM_FIELDS, INCLUDED_ITEM_KEYS, hasIncludedItems, listIncludedItems, parseIncludedItemKeys, type IncludedItemKey } from '../../../shared/includedItems.js';
import { isProgressOnlyScope, isStatusVisible, pickVisibleFields, resolveItemLink, type AssistantScope } from './scope.js';

const SOURCE = 'used-gear-workflow' as const;
const LISTING_SOURCE = 'approval-combined' as const;
const MAX_RESULTS = 25;
const MAX_SCAN = 500;

const ITEM_AND_DOC_TOOLS = [
  {
    name: 'search_items',
    description: 'Search inventory workflow items AND listings (the Listings page, incl. Ready for Publishing; listing results have kind "listing") — intake through post-publish — the user can see, including titles, prices, marketplace status and product specs where permitted. Optionally filter by free text (make, model, SKU, serial), exact Workflow Status, what the item comes with (includes) and feature keywords (features). Each result lists includedItems. Returns up to 25 items.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Free-text match on make, model, SKU or serial number.' },
        includes: {
          type: 'array',
          items: { type: 'string', enum: [...INCLUDED_ITEM_KEYS] },
          description: 'Only items that come with ALL of these. Use for "has a box", "with the original box", "comes with a remote/manual/power cable". A box noted as unusable does not count.',
        },
        features: {
          type: 'string',
          description: 'Keywords searched in Additional Items, key features, description and inclusion notes, e.g. "stands", "walnut case", "phono", "spikes". Every word must match.',
        },
        status: { type: 'string', description: 'Exact Workflow Status, e.g. "Testing In Progress", "Photography In Progress" or "Ready to List".' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_RESULTS },
      },
    },
  },
  {
    name: 'get_item',
    description: 'Get the details of one inventory item by its record id (starts with "rec").',
    input_schema: {
      type: 'object',
      properties: { record_id: { type: 'string' } },
      required: ['record_id'],
    },
  },
  {
    name: 'stage_counts',
    description: 'Count the items the user can see, grouped by Workflow Status.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'search_docs',
    description: 'Search the app guides and process documentation for how-to, workflow, stage, role and page questions (for example "what happens after testing?"). Returns the most relevant passages.',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Keywords describing the question.' } },
      required: ['query'],
    },
  },
] as const;

// Customer and seller data is personal data: full-access roles only.
const CUSTOMER_TOOLS = [
  {
    name: 'search_customers',
    description: 'Search customers/sellers (contacts) by name, email or location. Returns up to 10 with item and open follow-up counts.',
    input_schema: { type: 'object', properties: { query: { type: 'string' } } },
  },
  {
    name: 'get_customer',
    description: 'Get one customer by contact id (uuid from search_customers): contact details, their items, interactions and follow-ups.',
    input_schema: { type: 'object', properties: { contact_id: { type: 'string' } }, required: ['contact_id'] },
  },
  {
    name: 'get_seller_history',
    description: 'Get a seller\'s full history by email: items sold to us, amounts paid and refunded, interactions, open follow-ups and inquiries.',
    input_schema: { type: 'object', properties: { email: { type: 'string' } }, required: ['email'] },
  },
] as const;

// Sales, cost and earnings: admin, owner and developer only, like the Sales page and /api/dashboard finance routes.
const FINANCE_TOOLS = [
  {
    name: 'get_finance_summary',
    description: 'Cost on hand, sold items, revenue, cost, profit and margin. Optional from/to (YYYY-MM-DD) limit sold items by sold date; omit both for all time. Earnings only cover items with a recorded sale price.',
    input_schema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } } },
  },
  {
    name: 'get_buyers',
    description: 'Buyers (people who purchased) with items bought, total spent and last purchase. Optional search by name/email and from/to (YYYY-MM-DD) sold-date range. Returns totals plus up to 20 top buyers.',
    input_schema: { type: 'object', properties: { search: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } } },
  },
  {
    name: 'get_reports',
    description: 'Inventory counts by status, average days spent in each stage, and shipped items by brand.',
    input_schema: { type: 'object', properties: {} },
  },
] as const;

const SEO_TOOLS = [
  {
    name: 'get_seo_insights',
    description: 'SEO and AI-search (AIO) audit of one of our websites (resolutionavnyc.com by default, or stereobuyers.com): overall scores, site checks, scores by page type, biggest improvement opportunities, PageSpeed samples, AI-citation checks and real Google Search Console traffic (clicks, impressions, top queries and pages), plus the lowest-scoring pages with their top improvements. Optional filters narrow the page list. Scores are our own 0-100 checklists, not Google rankings.',
    input_schema: {
      type: 'object',
      properties: {
        site: { type: 'string', enum: ['resolutionav', 'stereobuyers'], description: 'Which website; defaults to resolutionav' },
        page_type: { type: 'string', enum: ['product', 'collection', 'blog', 'page', 'equipment', 'home'] },
        url_contains: { type: 'string', description: 'Part of a page URL, e.g. "mcintosh"' },
        sort_by: { type: 'string', enum: ['seo', 'aio', 'combined'], description: 'Which score to rank the lowest pages by' },
        limit: { type: 'number', description: 'Pages to return, 1-25 (default 10)' },
      },
    },
  },
] as const;

const ISSUE_TOOLS = [
  {
    name: 'search_issues',
    description: 'List issues from the Issues tracker (bugs, feature requests, questions): who submitted each, who it is assigned to, who resolved it, and its status. Use for "what is open", "status of issue 12" lookups by keyword, or "issues I submitted".',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words in the title or description, or an issue number' },
        status: { type: 'string', enum: ['open_all', ...ISSUE_STATUSES], description: 'open_all means open, in progress or blocked' },
        kind: { type: 'string', enum: [...ISSUE_KINDS] },
        site: { type: 'string', enum: [...ISSUE_SITES], description: 'rav, stereo_buyers or signal_path (this listing tool)' },
        mine: { type: 'boolean', description: 'Only issues the user submitted' },
        limit: { type: 'integer', minimum: 1, maximum: 25 },
      },
    },
  },
  {
    name: 'get_issue',
    description: 'Full details of one issue: description, status, assignee, resolver, resolution note, comments and history.',
    input_schema: { type: 'object', properties: { issue_id: { type: 'integer' } }, required: ['issue_id'] },
  },
  {
    name: 'create_issue',
    description: 'File a new issue in the tracker on the user\'s behalf (they are recorded as the submitter). Saves immediately, so only call it after the user has confirmed the title and details.',
    input_schema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: [...ISSUE_KINDS] },
        title: { type: 'string', description: 'Short summary, under 200 characters' },
        description: { type: 'string', description: 'What happened or what is needed; steps to reproduce for bugs' },
        priority: { type: 'string', enum: [...ISSUE_PRIORITIES], description: 'Defaults to normal' },
        site: { type: 'string', enum: [...ISSUE_SITES], description: 'Which site it is for: rav = Resolution AV store, stereo_buyers = Stereo Buyers, signal_path = Signal Path (this listing tool). Ask the user if unclear.' },
        area: { type: 'string', description: 'App page or feature it relates to' },
      },
      required: ['kind', 'title', 'site'],
    },
  },
] as const;

const INTAKE_TOOL = {
  name: 'propose_intake_item',
  description: 'Prepare (not save) a new inventory intake item as a draft for the user to review and confirm. Always send every known field, including values from earlier drafts. Returns the cleaned draft, missing required fields and invalid values. Select fields must match existing options exactly.',
  input_schema: {
    type: 'object',
    properties: Object.fromEntries(INTAKE_DRAFT_FIELDS.map((spec) => [spec.key, { type: 'string', description: spec.label }])),
  },
} as const;

const STAGE_TOOL = {
  name: 'propose_stage_update',
  description: 'Prepare (not save) a Testing or Photography form update for an existing item, for the user to review and confirm. Send every known field each time. Dates are YYYY-MM-DD, times are minutes. Select fields must match existing options exactly. Images are attached by the user in the draft card, not through you.',
  input_schema: {
    type: 'object',
    properties: {
      stage: { type: 'string', enum: ['testing', 'photos'] },
      record_id: { type: 'string', description: 'Item record id (starts with "rec")' },
      ...Object.fromEntries([...TESTING_DRAFT_FIELDS, ...PHOTOS_DRAFT_FIELDS].map((spec) => [spec.key, { type: 'string', description: spec.label }])),
    },
    required: ['stage', 'record_id'],
  },
} as const;

export function canDraftStage(scope: AssistantScope, stage: string): stage is 'testing' | 'photos' {
  return (stage === 'testing' || stage === 'photos') && scope.pages.includes(stage);
}

export function canDraftAnyStage(scope: AssistantScope): boolean {
  return canDraftStage(scope, 'testing') || canDraftStage(scope, 'photos');
}

export function canUseIssues(scope: AssistantScope): boolean {
  return scope.pages.includes('issues');
}

export function canDraftIntake(scope: AssistantScope): boolean {
  return scope.pages.includes('manual-intake') || scope.pages.includes('create-intake-item');
}

export function getAssistantToolDefinitions(scope: AssistantScope) {
  return [
    ...ITEM_AND_DOC_TOOLS,
    ...(scope.canViewCustomers ? CUSTOMER_TOOLS : []),
    ...(scope.canViewFinance ? FINANCE_TOOLS : []),
    ...(scope.canViewSeo ? SEO_TOOLS : []),
    ...(canUseIssues(scope) ? [...ISSUE_TOOLS, ISSUE_UPDATE_TOOL] : []),
    ...(canDraftIntake(scope) ? [INTAKE_TOOL] : []),
    ...(canDraftAnyStage(scope) ? [STAGE_TOOL] : []),
    ...(canChangeStatus(scope) ? [STATUS_CHANGE_TOOL] : []),
  ];
}

export interface AssistantToolContext {
  draft?: AssistantDraft;
  statusChange?: AssistantStatusChange;
  issueUpdate?: AssistantIssueUpdate;
}

function requireCustomerAccess(scope: AssistantScope): string | null {
  if (!scope.canViewCustomers) return 'You do not have access to customer data.';
  if (!process.env.DATABASE_URL?.trim()) return 'Customer data needs the Postgres database, which is not configured.';
  return null;
}

function requireFinanceAccess(scope: AssistantScope): string | null {
  if (!scope.canViewFinance) return 'You do not have access to sales or financial data.';
  if (!process.env.DATABASE_URL?.trim()) return 'Sales data needs the Postgres database, which is not configured.';
  return null;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function dateInput(value: unknown): string | null | 'invalid' {
  if (value === undefined || value === null || value === '') return null;
  return typeof value === 'string' && DATE_ONLY.test(value.trim()) ? value.trim() : 'invalid';
}

/** Amounts paid to sellers are financial data; roles without finance access see seller history without them. */
function stripSellerAmounts<T extends { totals?: unknown; items?: unknown }>(scope: AssistantScope, history: T): T {
  if (scope.canViewFinance) return history;
  const { paidAmount: _paid, refundAmount: _refund, ...totals } = (history.totals ?? {}) as Record<string, unknown>;
  const items = ((history.items ?? []) as Array<Record<string, unknown>>).map(({ paidAmount: _p, ...rest }) => rest);
  return { ...history, totals, items };
}

function withItemLinks<T extends { recordId?: string | null; sourceRecordId?: string | null }>(scope: AssistantScope, items: T[]) {
  return items.map((item) => {
    const id = item.recordId ?? item.sourceRecordId;
    const link = id ? resolveItemLink(scope, id, undefined) : undefined;
    return link ? { ...item, link } : item;
  });
}

const COUNT_SCAN = 5000;

/** Reads are filtered in the data store: the 500-record cap would otherwise hide the newest items, since records are ordered oldest first. */
type RecordRead = { query?: string; searchFields?: string[]; includes?: IncludedItemKey[]; status?: string; fields?: string[]; maxRecords?: number };

async function loadVisibleRecords(
  scope: AssistantScope,
  read: RecordRead = {},
): Promise<AirtableRecord[]> {
  const records = await getConfiguredRecords(SOURCE, {
    ...(isProgressOnlyScope(scope) ? { subset: 'workflow-progress' as const } : {}),
    ...(read.query ? { searchQuery: read.query, searchFields: read.searchFields ?? SEARCH_FIELDS } : {}),
    ...(read.includes?.length ? { includes: read.includes } : {}),
    ...(read.status ? { filters: { 'Workflow Status': read.status } } : {}),
    ...(read.fields ? { fields: read.fields } : {}),
    maxRecords: read.maxRecords ?? MAX_SCAN,
  });
  return records.filter((record) => isStatusVisible(scope, record.fields['Workflow Status']));
}

/** Listings (the Listings page, including Ready for Publishing) live in their own table, separate from workflow records. */
export function canViewListings(scope: AssistantScope): boolean {
  return scope.statuses === null && (scope.fullAccess || scope.pages.includes('listings'));
}

async function loadListingRecords(
  scope: AssistantScope,
  read: RecordRead = {},
): Promise<AirtableRecord[]> {
  if (!canViewListings(scope)) return [];
  try {
    return await getConfiguredRecords(LISTING_SOURCE, {
      ...(read.query ? { searchQuery: read.query, searchFields: read.searchFields ?? SEARCH_FIELDS } : {}),
      ...(read.includes?.length ? { includes: read.includes } : {}),
      ...(read.status ? { filters: { 'Workflow Status': read.status } } : {}),
      ...(read.fields ? { fields: read.fields } : {}),
      maxRecords: read.maxRecords ?? MAX_SCAN,
    });
  } catch (error) {
    // The listings table is optional context; its failure must not hide workflow results.
    logError('Assistant listing search failed', error);
    return [];
  }
}

const STATUS_LABELS: Record<string, string> = {
  'Awaiting Pre-Listing Review': 'Ready to List',
};

/** The app shows this stored status as "Ready to List"; the assistant should use the same name. */
export function displayStatus(status: unknown): string {
  const text = String(status ?? '');
  return STATUS_LABELS[text] ?? text;
}

/** A status filter can cover several stored statuses ("Ready to List" is stored two ways). */
export function expandStatusFilter(status: string): string[] {
  if (!status) return [];
  if (displayStatus(status) === 'Ready to List' || status.toLowerCase() === 'ready to list') return Object.keys(STATUS_LABELS);
  return [status];
}

function withStatusLabel<T extends Record<string, unknown>>(item: T): T & { statusLabel?: string } {
  const status = item['Workflow Status'];
  return status !== undefined && displayStatus(status) !== String(status) ? { ...item, statusLabel: displayStatus(status) } : item;
}

/** Box/manual/remote/power cable the item comes with, judged on the full record (a box noted unusable is left out), for fields this user can see. */
function includedItemsFor(scope: AssistantScope, record: AirtableRecord): { includedItems?: IncludedItemKey[] } {
  const visible = pickVisibleFields(scope, record.fields);
  const known = INCLUDED_ITEM_KEYS.filter((key) => INCLUDED_ITEM_FIELDS[key] in visible);
  if (known.length === 0) return {};
  const included = listIncludedItems(record.fields);
  return { includedItems: known.filter((key) => included.includes(key)) };
}

function summarizeListing(scope: AssistantScope, record: AirtableRecord) {
  return withStatusLabel({ id: record.id, kind: 'listing', link: `/listings/${record.id}`, ...pickVisibleFields(scope, record.fields), ...includedItemsFor(scope, record) });
}

function summarize(scope: AssistantScope, record: AirtableRecord) {
  const link = resolveItemLink(scope, record.id, record.fields['Workflow Status']);
  return withStatusLabel({ id: record.id, ...(link ? { link } : {}), ...pickVisibleFields(scope, record.fields), ...includedItemsFor(scope, record) });
}

type ItemSummary = { id: string; link?: string; [field: string]: unknown };

/** The same record can exist in the workflow and listings tables; report it once and point at both pages. */
export function mergeItemSummaries(workflow: ItemSummary[], listings: ItemSummary[]): ItemSummary[] {
  const listingById = new Map(listings.map((item) => [item.id, item]));
  const merged = workflow.map((item) => {
    const listing = listingById.get(item.id);
    if (!listing) return item;
    listingById.delete(item.id);
    return { ...item, listingLink: listing.link, listingStatus: listing['Workflow Status'], ...(listing.publishReadiness ? { publishReadiness: listing.publishReadiness } : {}) };
  });
  return [...merged, ...listingById.values()];
}

const READINESS_SAMPLE = 1000;
const READINESS_CACHE_MS = 10 * 60 * 1000;
let requiredNamesCache: { at: number; names: CombinedListingsRequiredFieldNames } | null = null;

async function getRequiredNames(): Promise<CombinedListingsRequiredFieldNames> {
  if (requiredNamesCache && Date.now() - requiredNamesCache.at < READINESS_CACHE_MS) return requiredNamesCache.names;
  // Same projection and subset as the listings-readiness summary, so required field names match the Listings page.
  const sample = await getConfiguredRecords(LISTING_SOURCE, { fields: [...APPROVAL_QUEUE_FIELDS], subset: 'listings-page', maxRecords: READINESS_SAMPLE });
  const names = getCombinedListingsRequiredFieldNames(sample);
  requiredNamesCache = { at: Date.now(), names };
  return names;
}

/** What is left before a listing can be published, using the same rules as the Ready for Publishing list. */
export async function describePublishReadiness(record: AirtableRecord): Promise<Record<string, unknown> | undefined> {
  try {
    const names = await getRequiredNames();
    const status = normalizeCombinedWorkflowStatus(record);
    if (isCombinedRecordAlreadyListed(record)) return { state: 'already listed' };
    if (!isCombinedRecordVisibleOnListingsPage(record)) return undefined;
    const sku = getRecordFieldText(record, ['SKU', 'eBay Inventory SKU', 'Shopify Variant 1 SKU', 'Shopify SKU', 'Variant SKU']);
    const shopifyMissing = getMissingRequiredFieldNames(record.fields, names.shopifyRequiredFieldNames);
    const ebayMissing = getMissingRequiredFieldNames(record.fields, names.ebayRequiredFieldNames);
    const reviewIssues = Array.from(new Set((['shopify', 'ebay'] as const).flatMap((target) => getListingReviewIssues({ target, fields: record.fields, recordId: record.id }))));
    const ready = isCombinedRecordReadyForPublishing(record, names.combinedRequiredFieldNames, names.shopifyRequiredFieldNames, names.ebayRequiredFieldNames);
    return {
      state: ready ? 'ready to publish' : 'not ready to publish',
      workflowStatus: displayStatus(status),
      ...(sku ? {} : { missingSku: true }),
      ...(shopifyMissing.length > 0 ? { shopifyMissingFields: shopifyMissing } : {}),
      ...(ebayMissing.length > 0 ? { ebayMissingFields: ebayMissing } : {}),
      ...(reviewIssues.length > 0 ? { needsReview: reviewIssues } : {}),
    };
  } catch (error) {
    logError('Assistant readiness check failed', error);
    return undefined;
  }
}

async function withReadiness<T extends { id: string }>(summary: T, record: AirtableRecord): Promise<T & { publishReadiness?: Record<string, unknown> }> {
  const publishReadiness = await describePublishReadiness(record);
  return publishReadiness ? { ...summary, publishReadiness } : summary;
}

const QUERY_NOISE = new Set(['sku', 'skus', 'item', 'items', 'listing', 'listings', 'number', 'no', 'id', 'the', 'for', 'of', '#']);

/** Drops label words the model often adds ("SKU 11750") that no field contains, which would make every search miss. */
export function cleanSearchQuery(query: string): string {
  const terms = query.split(/\s+/).filter(Boolean);
  const kept = terms.filter((term) => !QUERY_NOISE.has(term.toLowerCase().replace(/[:#]+$/g, '')));
  return (kept.length > 0 ? kept : terms).map((term) => term.replace(/^#/, '')).join(' ');
}

/** Few fields keep the DB-side LIKE fast; scanning every whitelisted field times out. */
const SEARCH_FIELDS = ['SKU', 'Variant SKU', 'Shopify SKU', 'Shopify REST Variant 1 SKU', 'eBay Inventory SKU', 'Item Title', 'Make', 'Model'];

function valueText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    const text = (value as { text?: unknown }).text;
    return typeof text === 'string' || typeof text === 'number' ? String(text) : JSON.stringify(value);
  }
  return String(value);
}

function matchesQuery(record: AirtableRecord, scope: AssistantScope, query: string): boolean {
  const haystack = Object.values(pickVisibleFields(scope, record.fields)).map((value) => valueText(value).toLowerCase());
  // Every word must appear somewhere, matching how the data store searches.
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((term) => haystack.some((value) => value.includes(term)));
}

export async function runAssistantTool(
  scope: AssistantScope,
  name: string,
  input: Record<string, unknown>,
  context: AssistantToolContext = {},
): Promise<unknown> {
  switch (name) {
    case 'search_items': {
      const query = typeof input.query === 'string' ? cleanSearchQuery(input.query.trim()) : '';
      const features = typeof input.features === 'string' ? input.features.trim().slice(0, 120) : '';
      const { keys: includes, unknown: unknownIncludes } = parseIncludedItemKeys(input.includes);
      if (unknownIncludes.length > 0) {
        return { error: `Unknown includes: ${unknownIncludes.join(', ')}. Use ${INCLUDED_ITEM_KEYS.join(', ')}; search other accessories with features.` };
      }
      const requestedStatus = typeof input.status === 'string' ? input.status.trim() : '';
      const statuses = expandStatusFilter(requestedStatus);
      // The store matches every word against any searched field, so feature words widen the fields rather than run a second search.
      const searchText = [query, features].filter(Boolean).join(' ');
      const searchFields = features ? Array.from(new Set([...SEARCH_FIELDS, ...FEATURE_SEARCH_FIELDS])) : SEARCH_FIELDS;
      const matchesFilters = (record: AirtableRecord) =>
        (statuses.length === 0 || statuses.includes(String(record.fields['Workflow Status'])))
        && (!searchText || matchesQuery(record, scope, searchText))
        && hasIncludedItems(record.fields, includes);
      const limit = Math.min(Math.max(Number(input.limit) || 10, 1), MAX_RESULTS);
      const loadAll = async (load: typeof loadVisibleRecords) =>
        (await Promise.all((statuses.length > 0 ? statuses : ['']).map((status) => load(scope, { query: searchText, searchFields, includes, status })))).flat().filter(matchesFilters);
      const matches = await loadAll(loadVisibleRecords);
      const listings = await loadAll(loadListingRecords);
      const items = mergeItemSummaries(
        matches.map((record) => summarize(scope, record)),
        await Promise.all(listings.slice(0, limit).map((record) => withReadiness(summarizeListing(scope, record), record))),
      );
      return { total: items.length, items: items.slice(0, limit) };
    }
    case 'get_item': {
      const recordId = typeof input.record_id === 'string' ? input.record_id.trim() : '';
      if (!/^rec[A-Za-z0-9]{10,}$/.test(recordId)) return { error: 'Invalid record id.' };
      try {
        const record = await getConfiguredRecord(SOURCE, recordId);
        if (!isStatusVisible(scope, record.fields['Workflow Status'])) {
          return { error: 'You do not have access to this item.' };
        }
        return summarize(scope, record);
      } catch {
        // Not a workflow record: it may be a listing.
      }
      if (canViewListings(scope)) {
        try {
          const listing = await getConfiguredRecord(LISTING_SOURCE, recordId);
          return await withReadiness(summarizeListing(scope, listing), listing);
        } catch {
          // fall through
        }
      }
      return { error: 'Item not found.' };
    }
    case 'stage_counts': {
      const counts: Record<string, number> = {};
      for (const record of await loadVisibleRecords(scope, { fields: ['Workflow Status'], maxRecords: COUNT_SCAN })) {
        const status = displayStatus(record.fields['Workflow Status'] ?? 'Unknown');
        counts[status] = (counts[status] ?? 0) + 1;
      }
      const listingCounts: Record<string, number> = {};
      for (const record of await loadListingRecords(scope, { fields: ['Workflow Status'], maxRecords: COUNT_SCAN })) {
        const status = displayStatus(record.fields['Workflow Status'] ?? 'Unknown');
        listingCounts[status] = (listingCounts[status] ?? 0) + 1;
      }
      return canViewListings(scope) ? { workflow: counts, listings: listingCounts } : counts;
    }
    case 'search_docs': {
      const query = typeof input.query === 'string' ? input.query.trim().slice(0, 300) : '';
      const results = await searchAllKnowledge(scope, query);
      return results.length > 0 ? { results } : { results: [], note: 'No matching documentation found.' };
    }
    case 'propose_intake_item': {
      if (!canDraftIntake(scope)) return { error: 'You do not have access to create intake items.' };
      context.draft = { kind: 'intake', ...await buildDraft('intake', input) };
      return { ...context.draft, note: 'Draft shown to the user with a Create button. It is NOT saved yet.' };
    }
    case 'propose_stage_update': {
      const stage = typeof input.stage === 'string' ? input.stage : '';
      if (!canDraftStage(scope, stage)) return { error: 'You do not have access to that form.' };
      const recordId = typeof input.record_id === 'string' ? input.record_id.trim() : '';
      if (!/^rec[A-Za-z0-9]{10,}$/.test(recordId)) return { error: 'Invalid record id.' };
      try {
        const record = await getConfiguredRecord(SOURCE, recordId);
        if (!isStatusVisible(scope, record.fields['Workflow Status'])) return { error: 'You do not have access to this item.' };
      } catch {
        return { error: 'Item not found.' };
      }
      const kind: DraftKind = stage;
      context.draft = { kind, recordId, ...await buildDraft(kind, input) };
      return { ...context.draft, note: 'Draft shown to the user with a Save button. It is NOT saved yet. Saving never changes the Workflow Status.' };
    }
    case 'propose_status_change': {
      const proposal = await proposeStatusChange(scope, input);
      if ('error' in proposal) return proposal;
      context.statusChange = proposal;
      return { ...proposal, note: 'Shown to the user with Move and Cancel buttons. The status has NOT changed yet.' };
    }
    case 'search_customers': {
      const denied = requireCustomerAccess(scope);
      if (denied) return { error: denied };
      const query = typeof input.query === 'string' ? input.query.trim().slice(0, 200) : '';
      return { contacts: await listContacts(getPostgresPool(), query, 10) };
    }
    case 'get_customer': {
      const denied = requireCustomerAccess(scope);
      if (denied) return { error: denied };
      const id = typeof input.contact_id === 'string' ? input.contact_id.trim() : '';
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { error: 'Invalid contact id.' };
      const detail = await getContactDetail(getPostgresPool(), id);
      return detail ? { ...detail, items: withItemLinks(scope, detail.items) } : { error: 'Customer not found.' };
    }
    case 'get_seller_history': {
      const denied = requireCustomerAccess(scope);
      if (denied) return { error: denied };
      const email = typeof input.email === 'string' ? input.email.trim().slice(0, 200) : '';
      if (!email) return { error: 'Email is required.' };
      const history = await getSellerHistory(getPostgresPool(), email);
      return history ? { ...stripSellerAmounts(scope, history), items: withItemLinks(scope, stripSellerAmounts(scope, history).items) } : { error: 'No seller found for that email.' };
    }
    case 'search_issues':
    case 'get_issue':
    case 'create_issue':
    case 'propose_issue_update': {
      if (!canUseIssues(scope)) return { error: 'You do not have access to the Issues tracker.' };
      if (!process.env.DATABASE_URL?.trim()) return { error: 'Issues need the Postgres database, which is not configured.' };
      if (name !== 'propose_issue_update') return await runIssueTool(scope, name, input);
      const proposal = await proposeIssueUpdate(getPostgresPool(), input);
      if ('error' in proposal) return proposal;
      context.issueUpdate = proposal;
      return { ...proposal, note: 'Shown to the user with Save and Cancel buttons. The issue has NOT changed yet.' };
    }
    case 'get_seo_insights': {
      if (!scope.canViewSeo) return { error: 'You do not have access to the SEO dashboard.' };
      if (!process.env.DATABASE_URL?.trim()) return { error: 'SEO data needs the Postgres database, which is not configured.' };
      return await getSeoInsights(input, scope);
    }
    case 'get_finance_summary':
    case 'get_buyers':
    case 'get_reports': {
      const denied = requireFinanceAccess(scope);
      if (denied) return { error: denied };
      const pool = getPostgresPool();
      if (name === 'get_reports') return await getReportsSummary(pool);
      const from = dateInput(input.from);
      const to = dateInput(input.to);
      if (from === 'invalid' || to === 'invalid') return { error: 'from and to must be YYYY-MM-DD dates.' };
      if (name === 'get_finance_summary') return await getFinanceSummary(pool, { from, to });
      const search = typeof input.search === 'string' ? input.search.trim().slice(0, 200) : '';
      const summary = await getBuyersSummary(pool, { search, from, to, limit: 20 });
      return { ...summary, buyers: summary.buyers.map((buyer) => ({ ...buyer, items: buyer.items.slice(0, 5) })) };
    }
    default:
      return { error: `Unknown tool ${name}.` };
  }
}

const SEO_PAGE_TYPES = new Set(['product', 'collection', 'blog', 'page', 'equipment', 'home']);

async function getSeoInsights(input: Record<string, unknown>, scope: { pages: readonly string[] }) {
  const allowed = SEO_SITE_IDS.filter((id) => scope.pages.includes(SEO_SITES[id].page));
  const requested = SEO_SITE_IDS.find((id) => id === input.site) ?? allowed[0];
  if (!requested || !allowed.includes(requested)) return { error: 'You do not have access to that website\'s SEO dashboard.' };
  const pool = getPostgresPool();
  const summary = await getSeoSummary(pool, { includePages: false, site: requested });
  if (!summary.latestRun) return { error: 'No SEO audit has run yet. An owner or developer can start one from the SEO & AI page.' };
  const pageType = typeof input.page_type === 'string' && SEO_PAGE_TYPES.has(input.page_type) ? input.page_type : null;
  const sortBy = input.sort_by === 'seo' || input.sort_by === 'aio' ? input.sort_by : 'combined';
  const pages = await queryPagesForAssistant(pool, {
    site: requested,
    pageType,
    urlContains: typeof input.url_contains === 'string' ? input.url_contains.trim().slice(0, 100) : null,
    sortBy,
    limit: typeof input.limit === 'number' ? input.limit : 10,
  });
  const { latestRun, citations } = summary;
  return {
    site: requested,
    lastAuditAt: latestRun.finishedAt,
    pagesAudited: latestRun.pageCount,
    avgSeoScore: latestRun.avgSeoScore,
    avgAioScore: latestRun.avgAioScore,
    failedSiteChecks: latestRun.siteChecks.filter((check) => !check.pass).map((check) => ({ label: check.label, detail: check.detail })),
    byType: summary.byType,
    biggestOpportunities: summary.topIssues.slice(0, 8),
    pageSpeedMobile: summary.pageSpeed.filter((row) => row.performance !== null).slice(0, 6).map(({ url, performance, lcpMs, cls, tbtMs }) => ({ url, performance, lcpMs, cls, tbtMs })),
    aiCitations: citations.latestRun ? {
      checkedAt: citations.latestRun.finishedAt,
      questions: citations.latestRun.questionCount,
      siteNamed: citations.latestRun.mentionedCount,
      siteCited: citations.latestRun.citedCount,
      notNamedFor: citations.checks.filter((check) => !check.mentioned && !check.error).map((check) => check.question),
    } : null,
    googleSearch: summary.searchConsole ? {
      last28Days: summary.searchConsole.current,
      previous28Days: summary.searchConsole.previous,
      throughDate: summary.searchConsole.rangeEnd,
      topQueries: summary.searchConsole.queries.slice(0, 15),
      topPages: summary.searchConsole.pages.slice(0, 10),
    } : 'Google Search Console is not connected for this site.',
    lowestPages: pages,
  };
}

async function runIssueTool(scope: AssistantScope, name: string, input: Record<string, unknown>) {
  const pool = getPostgresPool();
  if (name === 'search_issues') {
    const status = input.status === 'open_all' ? 'open_all' : ISSUE_STATUSES.find((value) => value === input.status) ?? null;
    const kind = ISSUE_KINDS.find((value) => value === input.kind) ?? null;
    const issues = await listIssues(pool, {
      status: status as IssueStatus | 'open_all' | null,
      kind,
      site: ISSUE_SITES.find((value) => value === input.site) ?? null,
      search: typeof input.query === 'string' ? input.query.slice(0, 100) : null,
      submittedBy: input.mine === true ? scope.actor?.email ?? null : null,
      limit: Math.min(Math.max(Number(input.limit) || 10, 1), MAX_RESULTS),
    });
    return {
      link: '/issues',
      issues: issues.map((issue) => ({
        id: issue.id, kind: issue.kind, site: issue.site, title: issue.title, status: issue.status, priority: issue.priority,
        submittedBy: issue.submittedBy.name, assignedTo: issue.assignedTo?.name ?? null, resolvedBy: issue.resolvedBy?.name ?? null, createdAt: issue.createdAt,
      })),
    };
  }
  if (name === 'get_issue') {
    const id = Number(input.issue_id);
    if (!Number.isInteger(id) || id < 1) return { error: 'Invalid issue id.' };
    const issue = await getIssue(pool, id);
    return issue ? { ...issue, comments: issue.comments.slice(-10), link: '/issues' } : { error: 'Issue not found.' };
  }
  if (!scope.actor) return { error: 'Could not tell who you are, so the issue was not filed.' };
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 200) : '';
  if (!title) return { error: 'A title is required.' };
  const site = ISSUE_SITES.find((value) => value === input.site);
  if (!site) return { error: 'Which site is this for: RAV, Stereo Buyers or Signal Path? Ask the user, then try again.' };
  const issue = await createIssue(pool, {
    kind: (ISSUE_KINDS.find((value) => value === input.kind) ?? 'bug') as IssueKind,
    title,
    description: typeof input.description === 'string' ? input.description.trim().slice(0, 5000) : '',
    priority: (ISSUE_PRIORITIES.find((value) => value === input.priority) ?? 'normal') as IssuePriority,
    site,
    area: typeof input.area === 'string' ? input.area.trim().slice(0, 100) || null : null,
    source: 'assistant',
  }, scope.actor);
  return { created: true, id: issue.id, title: issue.title, status: issue.status, link: '/issues' };
}

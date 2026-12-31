import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';

const cwd = process.cwd();
const awsDir = path.join(cwd, 'aws');
const defaultPort = Number(process.env.LOCAL_API_PORT || '3001');
const REBUILD_DEBOUNCE_MS = 150;
const WATCH_TARGETS = [
  path.join(awsDir, 'src'),
  path.join(awsDir, 'tsconfig.json'),
  path.join(awsDir, 'package.json'),
  path.join(cwd, '.env'),
  path.join(cwd, '.env.local'),
];

const ROUTES = [
  ['GET', '/api/dashboard/sellers-summary', 'handlers/dashboard/getSellersSummary.js', 'handler'],
  ['GET', '/api/dashboard/reports', 'handlers/dashboard/getReports.js', 'handler'],
  ['GET', '/api/dashboard/finance', 'handlers/dashboard/getFinance.js', 'handler'],
  ['GET', '/api/seo/summary', 'handlers/seo/getSummary.js', 'handler'],
  ['POST', '/api/seo/audit', 'handlers/seo/startAudit.js', 'handler'],
  ['GET', '/api/marketing/content', 'handlers/marketing/content.js', 'handler'],
  ['POST', '/api/marketing/content', 'handlers/marketing/content.js', 'handler'],
  ['PATCH', '/api/marketing/content/{contentId}', 'handlers/marketing/content.js', 'handler'],
  ['GET', '/api/marketing/facts', 'handlers/marketing/content.js', 'handler'],
  ['POST', '/api/marketing/facts', 'handlers/marketing/content.js', 'handler'],
  ['PATCH', '/api/marketing/facts/{factId}', 'handlers/marketing/content.js', 'handler'],
  ['GET', '/api/dashboard/buyers', 'handlers/dashboard/getBuyers.js', 'handler'],
  ['GET', '/api/dashboard/crm/contacts', 'handlers/crm/listContacts.js', 'handler'],
  ['POST', '/api/dashboard/crm/contacts', 'handlers/crm/saveContact.js', 'handler'],
  ['GET', '/api/dashboard/crm/contacts/{contactId}', 'handlers/crm/getContact.js', 'handler'],
  ['GET', '/api/dashboard/crm/contacts/{contactId}/older-requests', 'handlers/crm/listOlderRequests.js', 'handler'],
  ['PATCH', '/api/dashboard/crm/contacts/{contactId}', 'handlers/crm/saveContact.js', 'handler'],
  ['DELETE', '/api/dashboard/crm/contacts/{contactId}', 'handlers/crm/saveContact.js', 'handler'],
  ['POST', '/api/dashboard/crm/contacts/{contactId}/mailing-list', 'handlers/crm/saveContact.js', 'handler'],
  ['GET', '/api/dashboard/crm/duplicates', 'handlers/crm/merges.js', 'handler'],
  ['POST', '/api/dashboard/crm/duplicates/different', 'handlers/crm/merges.js', 'handler'],
  ['POST', '/api/dashboard/crm/merges', 'handlers/crm/merges.js', 'handler'],
  ['POST', '/api/dashboard/crm/merges/{mergeId}/undo', 'handlers/crm/merges.js', 'handler'],
  ['POST', '/api/dashboard/crm/contacts/{contactId}/interactions', 'handlers/crm/addInteraction.js', 'handler'],
  ['POST', '/api/dashboard/crm/contacts/{contactId}/follow-ups', 'handlers/crm/addFollowUp.js', 'handler'],
  ['GET', '/api/dashboard/crm/follow-ups/due', 'handlers/crm/listDueFollowUps.js', 'handler'],
  ['PATCH', '/api/dashboard/crm/follow-ups/{followUpId}', 'handlers/crm/closeFollowUp.js', 'handler'],
  ['GET', '/api/dashboard/crm/leads', 'handlers/crm/leads.js', 'handler'],
  ['POST', '/api/dashboard/crm/leads', 'handlers/crm/leads.js', 'handler'],
  ['PATCH', '/api/dashboard/crm/leads/{leadKey}', 'handlers/crm/leads.js', 'handler'],
  ['GET', '/api/dashboard/crm/leads/{leadKey}/interactions', 'handlers/crm/leads.js', 'handler'],
  ['POST', '/api/dashboard/crm/leads/{leadKey}/interactions', 'handlers/crm/leads.js', 'handler'],
  ['GET', '/api/dashboard/crm/leads/{leadKey}/follow-ups', 'handlers/crm/leads.js', 'handler'],
  ['POST', '/api/dashboard/crm/leads/{leadKey}/follow-ups', 'handlers/crm/leads.js', 'handler'],
  ['GET', '/api/dashboard/crm/leads/{leadKey}/images', 'handlers/crm/leads.js', 'handler'],
  ['POST', '/api/dashboard/crm/leads/{leadKey}/images', 'handlers/crm/leads.js', 'handler'],
  ['POST', '/api/dashboard/crm/leads/{leadKey}/images/finish', 'handlers/crm/leads.js', 'handler'],
  ['GET', '/api/dashboard/crm/lead-triage', 'handlers/crm/leads.js', 'handler'],
  ['POST', '/api/dashboard/crm/leads/{leadKey}/triage-feedback', 'handlers/crm/leads.js', 'handler'],
  ['GET', '/api/dashboard/crm/lead-values', 'handlers/crm/leads.js', 'handler'],
  ['POST', '/api/dashboard/crm/leads/{leadKey}/value-feedback', 'handlers/crm/leads.js', 'handler'],
  ['GET', '/api/dashboard/crm/status-events', 'handlers/crm/leads.js', 'handler'],
  ['GET', '/api/dashboard/crm/deals', 'handlers/crm/deals.js', 'handler'],
  ['POST', '/api/dashboard/crm/deals', 'handlers/crm/deals.js', 'handler'],
  ['PATCH', '/api/dashboard/crm/deals/{dealId}', 'handlers/crm/deals.js', 'handler'],
  ['GET', '/api/dashboard/crm/deals/{dealId}/interactions', 'handlers/crm/deals.js', 'handler'],
  ['POST', '/api/dashboard/crm/deals/{dealId}/interactions', 'handlers/crm/deals.js', 'handler'],
  ['GET', '/api/dashboard/crm/deals/{dealId}/follow-ups', 'handlers/crm/deals.js', 'handler'],
  ['POST', '/api/dashboard/crm/deals/{dealId}/follow-ups', 'handlers/crm/deals.js', 'handler'],
  ['GET', '/api/dashboard/crm/deals/{dealId}/images', 'handlers/crm/deals.js', 'handler'],
  ['POST', '/api/dashboard/crm/deals/{dealId}/images', 'handlers/crm/deals.js', 'handler'],
  ['POST', '/api/dashboard/crm/deals/{dealId}/images/finish', 'handlers/crm/deals.js', 'handler'],
  ['GET', '/api/dashboard/crm/pickups', 'handlers/crm/desk.js', 'handler'],
  ['POST', '/api/dashboard/crm/pickups', 'handlers/crm/desk.js', 'handler'],
  ['PATCH', '/api/dashboard/crm/pickups/{pickupId}', 'handlers/crm/desk.js', 'handler'],
  ['GET', '/api/dashboard/crm/trade-ins', 'handlers/crm/desk.js', 'handler'],
  ['POST', '/api/dashboard/crm/trade-ins', 'handlers/crm/desk.js', 'handler'],
  ['PATCH', '/api/dashboard/crm/trade-ins/{tradeInId}', 'handlers/crm/desk.js', 'handler'],
  ['GET', '/api/dashboard/crm/inquiries', 'handlers/crm/desk.js', 'handler'],
  ['POST', '/api/dashboard/crm/inquiries', 'handlers/crm/desk.js', 'handler'],
  ['PATCH', '/api/dashboard/crm/inquiries/{inquiryId}', 'handlers/crm/desk.js', 'handler'],
  ['POST', '/api/dashboard/crm/inquiries/{inquiryId}/draft', 'handlers/crm/desk.js', 'handler'],
  ['GET', '/api/dashboard/crm/listings', 'handlers/crm/desk.js', 'handler'],
  ['GET', '/api/dashboard/crm/mailboxes', 'handlers/crm/email.js', 'handler'],
  ['GET', '/api/dashboard/crm/email/threads', 'handlers/crm/email.js', 'handler'],
  ['GET', '/api/dashboard/crm/email/threads/{threadId}', 'handlers/crm/email.js', 'handler'],
  ['PATCH', '/api/dashboard/crm/email/threads/{threadId}', 'handlers/crm/email.js', 'handler'],
  ['GET', '/api/dashboard/crm/options', 'handlers/crm/options.js', 'handler'],
  ['PATCH', '/api/dashboard/crm/options/{kind}', 'handlers/crm/options.js', 'handler'],
  ['GET', '/api/dashboard/crm/replies', 'handlers/crm/pages.js', 'handler'],
  ['POST', '/api/dashboard/crm/replies', 'handlers/crm/pages.js', 'handler'],
  ['PATCH', '/api/dashboard/crm/replies/{replyId}', 'handlers/crm/pages.js', 'handler'],
  ['GET', '/api/dashboard/crm/wants', 'handlers/crm/pages.js', 'handler'],
  ['POST', '/api/dashboard/crm/wants', 'handlers/crm/pages.js', 'handler'],
  ['PATCH', '/api/dashboard/crm/wants/{wantId}', 'handlers/crm/pages.js', 'handler'],
  ['GET', '/api/dashboard/crm/review-requests', 'handlers/crm/pages.js', 'handler'],
  ['POST', '/api/dashboard/crm/review-requests', 'handlers/crm/pages.js', 'handler'],
  ['GET', '/api/dashboard/crm/vendors', 'handlers/crm/pages.js', 'handler'],
  ['POST', '/api/dashboard/crm/vendors', 'handlers/crm/pages.js', 'handler'],
  ['PATCH', '/api/dashboard/crm/vendors/{vendorId}', 'handlers/crm/pages.js', 'handler'],
  ['GET', '/api/audit/{source}/{recordId}', 'handlers/audit/getRecordHistory.js', 'handler'],
  ['POST', '/api/auth/login', 'handlers/auth/login.js', 'handler'],
  ['GET', '/api/auth/session', 'handlers/auth/resolveSession.js', 'handler'],
  ['POST', '/api/auth/password-reset/request', 'handlers/auth/requestPasswordReset.js', 'handler'],
  ['POST', '/api/auth/password-reset/confirm', 'handlers/auth/resetPassword.js', 'handler'],
  ['POST', '/api/auth/email-change/request', 'handlers/auth/requestEmailChange.js', 'handler'],
  ['POST', '/api/auth/email-change/confirm', 'handlers/auth/confirmEmailChange.js', 'handler'],
  ['POST', '/api/auth/password/change', 'handlers/auth/updatePassword.js', 'handler'],
  ['POST', '/api/auth/logout', 'handlers/auth/logout.js', 'handler'],
  ['POST', '/api/approval/normalize', 'handlers/approval/normalize.js', 'handler'],
  ['POST', '/api/approval/publish', 'handlers/approval/publish.js', 'handler'],
  ['POST', '/api/approval/takedown', 'handlers/approval/takeDown.js', 'handler'],
  ['GET', '/api/ebay/inventory-items', 'handlers/ebay/getInventoryItems.js', 'handler'],
  ['GET', '/api/ebay/offers', 'handlers/ebay/getOffers.js', 'handler'],
  ['GET', '/api/ebay/offers/{offerId}', 'handlers/ebay/getOffer.js', 'handler'],
  ['POST', '/api/ebay/offers/by-skus', 'handlers/ebay/getOffersForInventorySkus.js', 'handler'],
  ['GET', '/api/ebay/taxonomy/suggestions', 'handlers/ebay/searchCategorySuggestions.js', 'handler'],
  ['GET', '/api/ebay/taxonomy/category', 'handlers/ebay/getCategory.js', 'handler'],
  ['GET', '/api/ebay/taxonomy/root-categories', 'handlers/ebay/getRootCategories.js', 'handler'],
  ['GET', '/api/ebay/taxonomy/child-categories', 'handlers/ebay/getChildCategories.js', 'handler'],
  ['GET', '/api/ebay/package-types', 'handlers/ebay/getPackageTypes.js', 'handler'],
  ['GET', '/api/ebay/business-policies', 'handlers/ebay/getBusinessPolicies.js', 'handler'],
  ['GET', '/api/ebay/runtime-config', 'handlers/ebay/getRuntimeConfig.js', 'handler'],
  ['GET', '/api/ebay/dashboard-snapshot', 'handlers/ebay/getDashboardSnapshot.js', 'handler'],
  ['POST', '/api/ebay/sample-listings', 'handlers/ebay/createSampleListing.js', 'handler'],
  ['POST', '/api/ebay/sample-listings/publish', 'handlers/ebay/publishSampleDraftListing.js', 'handler'],
  ['POST', '/api/ebay/approval-listings/publish', 'handlers/ebay/pushApprovalBundle.js', 'handler'],
  ['POST', '/api/ebay/approval-listings/preview', 'handlers/ebay/getApprovalPreview.js', 'handler'],
  ['POST', '/api/ebay/images', 'handlers/ebay/uploadImage.js', 'handler'],
  ['GET', '/api/shopify/products', 'handlers/shopify/getProducts.js', 'handler'],
  ['GET', '/api/shopify/products/{productId}', 'handlers/shopify/getProduct.js', 'handler'],
  ['GET', '/api/shopify/collections', 'handlers/shopify/getCollections.js', 'handler'],
  ['GET', '/api/shopify/collections/search', 'handlers/shopify/searchCollections.js', 'handler'],
  ['GET', '/api/shopify/taxonomy-categories/search', 'handlers/shopify/searchTaxonomyCategories.js', 'handler'],
  ['GET', '/api/shopify/taxonomy-categories/resolve', 'handlers/shopify/resolveTaxonomyCategory.js', 'handler'],
  ['GET', '/api/shopify/taxonomy-categories/attributes', 'handlers/shopify/getTaxonomyCategoryAttributes.js', 'handler'],
  ['POST', '/api/shopify/product-set', 'handlers/shopify/upsertProduct.js', 'handler'],
  ['POST', '/api/shopify/product-set-with-collections', 'handlers/shopify/upsertProductWithCollections.js', 'handler'],
  ['POST', '/api/shopify/approval-listings/publish', 'handlers/shopify/publishApprovalListing.js', 'handler'],
  ['POST', '/api/shopify/approval-listings/preview', 'handlers/shopify/getApprovalPreview.js', 'handler'],
  ['POST', '/api/shopify/products/{productId}/collections', 'handlers/shopify/addProductToCollections.js', 'handler'],
  ['POST', '/api/shopify/products/{productId}/category', 'handlers/shopify/updateProductCategory.js', 'handler'],
  ['POST', '/api/shopify/images', 'handlers/shopify/uploadImage.js', 'handler'],
  ['POST', '/api/hooks/shopify/{topic}', 'handlers/shopify/receiveWebhook.js', 'handler'],
  ['POST', '/api/hooks/ebay/listings', 'handlers/ebay/receiveWebhook.js', 'handler'],
  ['GET', '/api/hooks/ebay/notifications', 'handlers/ebay/receiveNotification.js', 'handler'],
  ['POST', '/api/hooks/ebay/notifications', 'handlers/ebay/receiveNotification.js', 'handler'],
  ['GET', '/api/jotform/forms', 'handlers/jotform/getForms.js', 'handler'],
  ['GET', '/api/jotform/forms/{formId}/submissions', 'handlers/jotform/getFormSubmissions.js', 'handler'],
  ['POST', '/api/hooks/jotform/submissions', 'handlers/jotform/ingestSubmissionWebhook.js', 'handler'],
  ['POST', '/api/intake/submissions', 'handlers/intake/submitIntake.js', 'handler'],
  ['POST', '/api/intake/test-submissions', 'handlers/intake/testIntake.js', 'handler'],
  ['POST', '/api/intake/public-submissions', 'handlers/intake/submitPublicIntake.js', 'handler'],
  ['POST', '/api/intake/public-uploads', 'handlers/intake/createPhotoUploads.js', 'handler'],
  ['GET', '/api/airtable/listings', 'handlers/records/getListings.js', 'handler'],
  ['GET', '/api/records/listings', 'handlers/records/getListings.js', 'handler'],
  ['GET', '/api/airtable/configured-records', 'handlers/records/getConfiguredRecords.js', 'handler'],
  ['GET', '/api/records/configured-records', 'handlers/records/getConfiguredRecords.js', 'handler'],
  ['GET', '/api/airtable/configured-records/{source}/{recordId}', 'handlers/records/getConfiguredRecord.js', 'handler'],
  ['GET', '/api/records/configured-records/{source}/{recordId}', 'handlers/records/getConfiguredRecord.js', 'handler'],
  ['GET', '/api/records/request-documents/{recordId}', 'handlers/records/getRequestDocuments.js', 'handler'],
  ['GET', '/api/airtable/configured-metadata', 'handlers/records/getConfiguredMetadata.js', 'handler'],
  ['GET', '/api/records/configured-metadata', 'handlers/records/getConfiguredMetadata.js', 'handler'],
  ['POST', '/api/airtable/configured-records/{source}', 'handlers/records/upsertConfiguredRecord.js', 'createHandler'],
  ['POST', '/api/records/configured-records/{source}', 'handlers/records/upsertConfiguredRecord.js', 'createHandler'],
  ['PATCH', '/api/airtable/configured-records/{source}/{recordId}', 'handlers/records/upsertConfiguredRecord.js', 'updateHandler'],
  ['PATCH', '/api/records/configured-records/{source}/{recordId}', 'handlers/records/upsertConfiguredRecord.js', 'updateHandler'],
  ['DELETE', '/api/airtable/configured-records/{source}/{recordId}', 'handlers/records/deleteConfiguredRecord.js', 'handler'],
  ['DELETE', '/api/records/configured-records/{source}/{recordId}', 'handlers/records/deleteConfiguredRecord.js', 'handler'],
  ['POST', '/api/airtable/configured-attachments/{source}/{recordId}/direct-upload/{action}', 'handlers/records/directWorkflowImageUpload.js', 'handler'],
  ['POST', '/api/records/configured-attachments/{source}/{recordId}/direct-upload/{action}', 'handlers/records/directWorkflowImageUpload.js', 'handler'],
  ['POST', '/api/airtable/configured-attachments/{source}/{recordId}/{fieldId}', 'handlers/records/uploadConfiguredAttachment.js', 'handler'],
  ['POST', '/api/records/configured-attachments/{source}/{recordId}/{fieldId}', 'handlers/records/uploadConfiguredAttachment.js', 'handler'],
  ['GET', '/api/media/{key+}', 'handlers/media/getMedia.js', 'handler'],
  ['POST', '/api/ai/identify-equipment', 'handlers/ai/identifyEquipment.js', 'handler'],
  ['POST', '/api/assistant/chat', 'handlers/ai/assistantChat.js', 'handler'],
  ['GET', '/api/assistant/insights', 'handlers/ai/assistantInsights.js', 'handler'],
  ['GET', '/api/issues', 'handlers/issues/issues.js', 'handler'],
  ['POST', '/api/issues', 'handlers/issues/issues.js', 'handler'],
  ['GET', '/api/issues/{issueId}', 'handlers/issues/issues.js', 'handler'],
  ['PATCH', '/api/issues/{issueId}', 'handlers/issues/issues.js', 'handler'],
  ['POST', '/api/issues/{issueId}/comments', 'handlers/issues/issues.js', 'handler'],
  ['POST', '/api/issues/{issueId}/images', 'handlers/issues/issues.js', 'handler'],
  ['DELETE', '/api/issues/{issueId}/images/{imageId}', 'handlers/issues/issues.js', 'handler'],
  ['POST', '/api/ai/generate-description', 'handlers/ai/generateDescription.js', 'handler'],
  ['POST', '/api/gmail/send', 'handlers/gmail/send.js', 'handler'],
  ['POST', '/api/analytics/events', 'handlers/analytics/postEvent.js', 'handler'],
  ['GET', '/api/hifishark/model/{slug}', 'handlers/hifishark/getModel.js', 'handler'],
].map(([method, routePath, modulePath, exportName]) => ({
  method,
  routePath,
  modulePath,
  exportName,
  ...compileRoute(routePath),
}));

function compileRoute(routePath) {
  const pathParamNames = [];
  const pattern = routePath.replace(/\{([^}]+)\}/g, (_, name) => {
    const isGreedy = name.endsWith('+');
    pathParamNames.push(isGreedy ? name.slice(0, -1) : name);
    return isGreedy ? '(.+)' : '([^/]+)';
  });

  return {
    pathParamNames,
    routeRegex: new RegExp(`^${pattern}$`),
  };
}

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  return dotenv.parse(fs.readFileSync(filePath, 'utf8'));
}

function getMergedEnv() {
  return {
    ...readEnvFile(path.join(cwd, '.env')),
    ...readEnvFile(path.join(cwd, '.env.local')),
    ...process.env,
  };
}

function requireEnv(mergedEnv, name) {
  const value = mergedEnv[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function getOptionalEnv(mergedEnv, name) {
  const value = mergedEnv[name]?.trim();
  return value || '';
}

function setAwsEnv() {
  const mergedEnv = getMergedEnv();

  process.env.JOTFORM_API_KEY = requireEnv(mergedEnv, 'VITE_JOTFORM_API_KEY');
  process.env.JOTFORM_WEBHOOK_SECRET = getOptionalEnv(mergedEnv, 'JOTFORM_WEBHOOK_SECRET') || getOptionalEnv(mergedEnv, 'VITE_JOTFORM_WEBHOOK_SECRET');
  process.env.INTAKE_API_KEY = getOptionalEnv(mergedEnv, 'INTAKE_API_KEY');
  for (const name of ['INTAKE_PUBLIC_ENABLED', 'INTAKE_PUBLIC_ORIGIN_SECRET', 'INTAKE_PUBLIC_ALLOWED_ORIGINS', 'INTAKE_PUBLIC_RATE_LIMITS', 'INTAKE_UPLOAD_BUCKET', 'INTAKE_ALERT_EMAIL']) {
    process.env[name] = getOptionalEnv(mergedEnv, name);
  }
  // Data layer settings are passed through as-is, so local dev can run on Postgres.
  for (const name of ['DATABASE_URL', 'AIRTABLE_DISABLED']) {
    const value = getOptionalEnv(mergedEnv, name);
    if (value) process.env[name] = value;
  }
  // With Airtable switched off (Postgres-only), no key is needed.
  const airtableDisabled = ['1', 'true', 'yes', 'on'].includes(getOptionalEnv(mergedEnv, 'AIRTABLE_DISABLED').toLowerCase());
  process.env.AIRTABLE_API_KEY = airtableDisabled
    ? getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_API_KEY')
    : requireEnv(mergedEnv, 'VITE_AIRTABLE_API_KEY');
  process.env.AIRTABLE_BASE_ID = requireEnv(mergedEnv, 'VITE_AIRTABLE_BASE_ID');
  process.env.ALLOWED_AIRTABLE_TABLE_NAME = requireEnv(mergedEnv, 'VITE_AIRTABLE_TABLE_NAME');
  process.env.AIRTABLE_USERS_TABLE_REF = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_USERS_TABLE_REF');
  process.env.AIRTABLE_USERS_TABLE_NAME = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_USERS_TABLE_NAME');
  process.env.AIRTABLE_USER_GUIDE_TABLE_REF = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_USER_GUIDE_TABLE_REF');
  process.env.AIRTABLE_USER_GUIDE_TABLE_NAME = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_USER_GUIDE_TABLE_NAME');
  process.env.AIRTABLE_APPROVAL_TABLE_REF = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_APPROVAL_TABLE_REF');
  process.env.AIRTABLE_APPROVAL_TABLE_NAME = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_APPROVAL_TABLE_NAME');
  process.env.AIRTABLE_SHOPIFY_APPROVAL_TABLE_REF = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_SHOPIFY_APPROVAL_TABLE_REF');
  process.env.AIRTABLE_SHOPIFY_APPROVAL_TABLE_NAME = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_SHOPIFY_APPROVAL_TABLE_NAME');
  process.env.AIRTABLE_SHOPIFY_VENDORS_TABLE_REF =
    getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_SHOPIFY_VENDORS_TABLE_REF')
    || 'apprsAm2FOohEmL2u/tblF0B5TUhy20hJCv/viwx2RONDo3Ii85Gl';
  process.env.AIRTABLE_SHOPIFY_VENDORS_TABLE_NAME =
    getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_SHOPIFY_VENDORS_TABLE_NAME')
    || 'tblF0B5TUhy20hJCv';
  process.env.AIRTABLE_WORKFLOW_IMAGE_ROLES_TABLE_REF = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_WORKFLOW_IMAGE_ROLES_TABLE_REF');
  process.env.AIRTABLE_WORKFLOW_IMAGE_ROLES_TABLE_NAME = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_WORKFLOW_IMAGE_ROLES_TABLE_NAME');
  process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_REF = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_COMBINED_LISTINGS_TABLE_REF');
  process.env.AIRTABLE_COMBINED_LISTINGS_TABLE_NAME = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_COMBINED_LISTINGS_TABLE_NAME');

  process.env.SHOPIFY_STORE_DOMAIN = requireEnv(mergedEnv, 'VITE_SHOPIFY_STORE_DOMAIN');
  process.env.SHOPIFY_OAUTH_ACCESS_TOKEN = getOptionalEnv(mergedEnv, 'VITE_SHOPIFY_OAUTH_ACCESS_TOKEN');
  process.env.SHOPIFY_ADMIN_API_TOKEN = getOptionalEnv(mergedEnv, 'VITE_SHOPIFY_ADMIN_API_TOKEN');
  process.env.SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_OAUTH_ACCESS_TOKEN || process.env.SHOPIFY_ADMIN_API_TOKEN;
  process.env.SHOPIFY_LOCATION_ID = getOptionalEnv(mergedEnv, 'VITE_SHOPIFY_LOCATION_ID');
  process.env.SHOPIFY_INVENTORY_LOCATION_ID = getOptionalEnv(mergedEnv, 'SHOPIFY_INVENTORY_LOCATION_ID')
    || getOptionalEnv(mergedEnv, 'VITE_SHOPIFY_INVENTORY_LOCATION_ID')
    || process.env.SHOPIFY_LOCATION_ID;
  process.env.SHOPIFY_WEBHOOK_SECRET = getOptionalEnv(mergedEnv, 'SHOPIFY_WEBHOOK_SECRET')
    || getOptionalEnv(mergedEnv, 'VITE_SHOPIFY_WEBHOOK_SECRET')
    || getOptionalEnv(mergedEnv, 'VITE_SHOPIFY_CLIENT_SECRET');
  process.env.SHOPIFY_WEBHOOK_BASE_URL = getOptionalEnv(mergedEnv, 'SHOPIFY_WEBHOOK_BASE_URL')
    || getOptionalEnv(mergedEnv, 'VITE_SHOPIFY_WEBHOOK_BASE_URL');

  process.env.EBAY_ENV = getOptionalEnv(mergedEnv, 'VITE_EBAY_ENV');
  process.env.EBAY_CLIENT_ID = getOptionalEnv(mergedEnv, 'VITE_EBAY_CLIENT_ID');
  process.env.EBAY_CLIENT_SECRET = getOptionalEnv(mergedEnv, 'VITE_EBAY_CLIENT_SECRET');
  process.env.EBAY_REFRESH_TOKEN = getOptionalEnv(mergedEnv, 'VITE_EBAY_REFRESH_TOKEN');
  process.env.EBAY_AUTH_HOST = getOptionalEnv(mergedEnv, 'VITE_EBAY_AUTH_HOST');
  process.env.EBAY_APP_SCOPE = getOptionalEnv(mergedEnv, 'VITE_EBAY_APP_SCOPE');
  process.env.EBAY_LOCATION_KEY = getOptionalEnv(mergedEnv, 'VITE_EBAY_LOCATION_KEY');
  process.env.EBAY_LOCATION_NAME = getOptionalEnv(mergedEnv, 'VITE_EBAY_LOCATION_NAME');
  process.env.EBAY_LOCATION_COUNTRY = getOptionalEnv(mergedEnv, 'VITE_EBAY_LOCATION_COUNTRY');
  process.env.EBAY_LOCATION_POSTAL_CODE = getOptionalEnv(mergedEnv, 'VITE_EBAY_LOCATION_POSTAL_CODE');
  process.env.EBAY_LOCATION_CITY = getOptionalEnv(mergedEnv, 'VITE_EBAY_LOCATION_CITY');
  process.env.EBAY_LOCATION_STATE = getOptionalEnv(mergedEnv, 'VITE_EBAY_LOCATION_STATE');
  process.env.EBAY_FULFILLMENT_POLICY_ID = getOptionalEnv(mergedEnv, 'VITE_EBAY_FULFILLMENT_POLICY_ID');
  process.env.EBAY_PAYMENT_POLICY_ID = getOptionalEnv(mergedEnv, 'VITE_EBAY_PAYMENT_POLICY_ID');
  process.env.EBAY_RETURN_POLICY_ID = getOptionalEnv(mergedEnv, 'VITE_EBAY_RETURN_POLICY_ID');
  process.env.EBAY_LISTING_API = getOptionalEnv(mergedEnv, 'VITE_EBAY_LISTING_API');
  process.env.EBAY_WEBHOOK_SECRET = getOptionalEnv(mergedEnv, 'EBAY_WEBHOOK_SECRET')
    || getOptionalEnv(mergedEnv, 'VITE_EBAY_WEBHOOK_SECRET');
  process.env.EBAY_NOTIFICATION_VERIFICATION_TOKEN = getOptionalEnv(mergedEnv, 'EBAY_NOTIFICATION_VERIFICATION_TOKEN')
    || getOptionalEnv(mergedEnv, 'VITE_EBAY_NOTIFICATION_VERIFICATION_TOKEN');
  process.env.EBAY_WEBHOOK_BASE_URL = getOptionalEnv(mergedEnv, 'EBAY_WEBHOOK_BASE_URL')
    || getOptionalEnv(mergedEnv, 'VITE_EBAY_WEBHOOK_BASE_URL');

  process.env.GOOGLE_GMAIL_ACCESS_TOKEN = getOptionalEnv(mergedEnv, 'VITE_GOOGLE_GMAIL_ACCESS_TOKEN');
  process.env.GOOGLE_GMAIL_FROM_EMAIL = getOptionalEnv(mergedEnv, 'VITE_GOOGLE_GMAIL_FROM_EMAIL');
  for (const name of ['MEDIA_BUCKET', 'MEDIA_PUBLIC_BASE_URL', 'AWS_REGION']) {
    if (getOptionalEnv(mergedEnv, name)) process.env[name] = getOptionalEnv(mergedEnv, name);
  }
  process.env.APP_AUTH_TOKEN_SECRET =
    getOptionalEnv(mergedEnv, 'APP_AUTH_TOKEN_SECRET')
    || getOptionalEnv(mergedEnv, 'VITE_APP_AUTH_TOKEN_SECRET')
    || 'local-dev-auth-secret';

  process.env.OPENAI_API_KEY = getOptionalEnv(mergedEnv, 'VITE_OPENAI_API_KEY');
  process.env.ANTHROPIC_API_KEY = getOptionalEnv(mergedEnv, 'ANTHROPIC_API_KEY');
  process.env.ANTHROPIC_MODEL = getOptionalEnv(mergedEnv, 'ANTHROPIC_MODEL');
  process.env.ANTHROPIC_WEB_SEARCH = getOptionalEnv(mergedEnv, 'ANTHROPIC_WEB_SEARCH');
  process.env.OPENAI_MODEL = getOptionalEnv(mergedEnv, 'VITE_OPENAI_MODEL');
  process.env.GITHUB_TOKEN = getOptionalEnv(mergedEnv, 'VITE_GITHUB_TOKEN');
  process.env.AI_PROVIDER = getOptionalEnv(mergedEnv, 'VITE_AI_PROVIDER');
  process.env.ANALYTICS_FORWARD_ENDPOINT = getOptionalEnv(mergedEnv, 'ANALYTICS_FORWARD_ENDPOINT') || getOptionalEnv(mergedEnv, 'VITE_ANALYTICS_ENDPOINT');
  process.env.APP_AUTH_COOKIE_SECURE_MODE = getOptionalEnv(mergedEnv, 'APP_AUTH_COOKIE_SECURE_MODE') || 'never';
  process.env.APP_AUTH_COOKIE_SAME_SITE = getOptionalEnv(mergedEnv, 'APP_AUTH_COOKIE_SAME_SITE') || 'Lax';
  process.env.APP_AUTH_COOKIE_DOMAIN = getOptionalEnv(mergedEnv, 'APP_AUTH_COOKIE_DOMAIN');

  const viewId = getOptionalEnv(mergedEnv, 'VITE_AIRTABLE_VIEW_ID');
  if (viewId) {
    process.env.ALLOWED_AIRTABLE_VIEW_ID = viewId;
  } else {
    delete process.env.ALLOWED_AIRTABLE_VIEW_ID;
  }
}

function buildAwsDist() {
  execFileSync('npx', ['tsc', '-p', 'tsconfig.json'], { cwd: awsDir, stdio: 'inherit' });
}

async function loadHandlers(cacheKey) {
  const loadedHandlers = [];

  for (const route of ROUTES) {
    const moduleUrl = `${pathToFileURL(path.join(awsDir, 'dist', route.modulePath)).href}?v=${cacheKey}`;
    const loadedModule = await import(moduleUrl);
    const handler = loadedModule[route.exportName];

    if (typeof handler !== 'function') {
      throw new Error(`Missing export ${route.exportName} in ${route.modulePath}`);
    }

    loadedHandlers.push({
      ...route,
      handler,
    });
  }

  return loadedHandlers;
}

function formatWatchPath(changedPath) {
  const relativePath = path.relative(cwd, changedPath);
  return relativePath || changedPath;
}

function shouldIgnoreWatchPath(changedPath) {
  const normalized = changedPath.replace(/\\/g, '/');
  return normalized.includes('/aws/dist/') || normalized.endsWith('/.DS_Store') || normalized.endsWith('.DS_Store');
}

function createWatcher(targetPath, onChange, watchers, watchedDirectories) {
  if (!fs.existsSync(targetPath)) return;

  const stats = fs.statSync(targetPath);

  if (!stats.isDirectory()) {
    // macOS reports reads of a watched file as changes; reloading re-reads it and loops, so only react to a new mtime.
    let lastMtimeMs = stats.mtimeMs;
    const watcher = fs.watch(targetPath, () => {
      try {
        const { mtimeMs } = fs.statSync(targetPath);
        if (mtimeMs === lastMtimeMs) return;
        lastMtimeMs = mtimeMs;
      } catch {
        // File briefly missing during a save; reload anyway.
      }
      onChange(targetPath);
    });
    watcher.on('error', (error) => {
      console.error(`[local-api] Watch error for ${formatWatchPath(targetPath)}:`, error instanceof Error ? error.message : String(error));
    });
    watchers.push(watcher);
    return;
  }

  const realDirectoryPath = fs.realpathSync(targetPath);
  if (watchedDirectories.has(realDirectoryPath)) return;
  watchedDirectories.add(realDirectoryPath);

  const watcher = fs.watch(targetPath, (eventType, filename) => {
    if (eventType !== 'change' && eventType !== 'rename') return;

    const resolvedPath = typeof filename === 'string' && filename.length > 0
      ? path.join(targetPath, filename)
      : targetPath;

    if (shouldIgnoreWatchPath(resolvedPath)) return;

    if (fs.existsSync(resolvedPath)) {
      try {
        if (fs.statSync(resolvedPath).isDirectory()) {
          createWatcher(resolvedPath, onChange, watchers, watchedDirectories);
        }
      } catch {
        // Ignore transient filesystem races while editors save files.
      }
    }

    onChange(resolvedPath);
  });

  watcher.on('error', (error) => {
    console.error(`[local-api] Watch error for ${formatWatchPath(targetPath)}:`, error instanceof Error ? error.message : String(error));
  });
  watchers.push(watcher);

  fs.readdirSync(targetPath, { withFileTypes: true }).forEach((entry) => {
    if (!entry.isDirectory()) return;
    createWatcher(path.join(targetPath, entry.name), onChange, watchers, watchedDirectories);
  });
}

function watchApiSources(onChange) {
  const watchers = [];
  const watchedDirectories = new Set();

  WATCH_TARGETS.forEach((targetPath) => {
    createWatcher(targetPath, onChange, watchers, watchedDirectories);
  });

  return () => {
    watchers.forEach((watcher) => watcher.close());
  };
}

function findRoute(routes, method, pathname) {
  for (const route of routes) {
    if (route.method !== method) continue;
    const match = pathname.match(route.routeRegex);
    if (!match) continue;

    const pathParameters = {};
    route.pathParamNames.forEach((name, index) => {
      pathParameters[name] = decodeURIComponent(match[index + 1]);
    });

    return {
      route,
      pathParameters,
    };
  }

  return null;
}

function toSingleValueQueryParams(searchParams) {
  const queryStringParameters = {};
  for (const [key, value] of searchParams.entries()) {
    queryStringParameters[key] = value;
  }

  return Object.keys(queryStringParameters).length > 0 ? queryStringParameters : undefined;
}

function getResponseOrigin(request) {
  const rawOrigin = request.headers.origin;
  if (!rawOrigin) {
    return undefined;
  }

  const configuredOrigins = String(process.env.APP_ALLOWED_ORIGINS || 'http://127.0.0.1:3000,http://localhost:3000')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  return configuredOrigins.includes(rawOrigin) ? rawOrigin : undefined;
}

function parseRequestCookies(request) {
  const rawCookieHeader = request.headers.cookie;
  if (!rawCookieHeader) {
    return undefined;
  }

  const joined = Array.isArray(rawCookieHeader) ? rawCookieHeader.join('; ') : rawCookieHeader;
  const cookies = joined
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean);

  return cookies.length > 0 ? cookies : undefined;
}

async function readRequestBody(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }

  if (chunks.length === 0) return undefined;
  return Buffer.concat(chunks).toString('utf8');
}

function writeCorsResponse(request, response) {
  const origin = getResponseOrigin(request);
  if (!origin) {
    response.writeHead(403);
    response.end();
    return;
  }

  response.writeHead(204, {
    'access-control-allow-origin': origin,
    'access-control-allow-headers': 'content-type,authorization,x-csrf-token',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'access-control-allow-credentials': 'true',
    vary: 'origin',
  });
  response.end();
}

async function main() {
  let routes = [];
  let shuttingDown = false;
  let reloadInFlight = false;
  let reloadQueued = false;
  let pendingReason = 'startup';
  let reloadTimer;

  const rebuildRoutes = async (reason) => {
    pendingReason = reason;
    if (reloadInFlight) {
      reloadQueued = true;
      return;
    }

    reloadInFlight = true;

    do {
      const activeReason = pendingReason;
      reloadQueued = false;
      const startedAt = Date.now();

      try {
        setAwsEnv();
        buildAwsDist();
        routes = await loadHandlers(startedAt);

        const verb = activeReason === 'startup' ? 'Built' : 'Reloaded';
        console.log(`[local-api] ${verb} handlers for ${activeReason} in ${Date.now() - startedAt}ms`);
      } catch (error) {
        console.error(`[local-api] Failed to rebuild handlers for ${activeReason}:`, error instanceof Error ? error.message : String(error));
        if (routes.length === 0) {
          throw error;
        }
        console.error('[local-api] Continuing with the previous successful handler build.');
      }
    } while (reloadQueued && !shuttingDown);

    reloadInFlight = false;
  };

  await rebuildRoutes('startup');

  const stopWatching = watchApiSources((changedPath) => {
    if (shuttingDown || shouldIgnoreWatchPath(changedPath)) return;

    const nextReason = formatWatchPath(changedPath);
    if (reloadTimer) {
      clearTimeout(reloadTimer);
    }

    reloadTimer = setTimeout(() => {
      void rebuildRoutes(`change in ${nextReason}`);
    }, REBUILD_DEBOUNCE_MS);
  });

  const server = createServer(async (request, response) => {
    try {
      if (!request.url || !request.method) {
        response.writeHead(400, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ message: 'Invalid request URL' }));
        return;
      }

      if (request.method === 'OPTIONS') {
        writeCorsResponse(request, response);
        return;
      }

      const requestUrl = new URL(request.url, `http://${request.headers.host || '127.0.0.1'}`);

      if (request.method.toUpperCase() === 'GET' && requestUrl.pathname === '/') {
        const origin = getResponseOrigin(request);
        response.writeHead(200, {
          'content-type': 'application/json',
          ...(origin
            ? {
                'access-control-allow-origin': origin,
                'access-control-allow-credentials': 'true',
                vary: 'origin',
              }
            : {}),
        });
        response.end(JSON.stringify({
          ok: true,
          service: 'local-api',
          message: 'Local API is running. Open the frontend on http://127.0.0.1:3000 and let Vite proxy /api requests here.',
          frontendOrigin: 'http://127.0.0.1:3000',
          apiPrefix: '/api',
          healthUrl: `http://127.0.0.1:${defaultPort}/health`,
        }));
        return;
      }

      if (request.method.toUpperCase() === 'GET' && requestUrl.pathname === '/health') {
        const origin = getResponseOrigin(request);
        response.writeHead(200, {
          'content-type': 'application/json',
          ...(origin
            ? {
                'access-control-allow-origin': origin,
                'access-control-allow-credentials': 'true',
                vary: 'origin',
              }
            : {}),
        });
        response.end(JSON.stringify({
          ok: true,
          service: 'local-api',
          port: defaultPort,
        }));
        return;
      }

      if (request.method.toUpperCase() === 'GET' && requestUrl.pathname === '/api/health') {
        const origin = getResponseOrigin(request);
        response.writeHead(200, {
          'content-type': 'application/json',
          ...(origin
            ? {
                'access-control-allow-origin': origin,
                'access-control-allow-credentials': 'true',
                vary: 'origin',
              }
            : {}),
        });
        response.end(JSON.stringify({
          ok: true,
          service: 'local-api',
          port: defaultPort,
          apiPrefix: '/api',
        }));
        return;
      }

      const matched = findRoute(routes, request.method.toUpperCase(), requestUrl.pathname);

      if (!matched) {
        const origin = getResponseOrigin(request);
        response.writeHead(404, {
          'content-type': 'application/json',
          ...(origin
            ? {
                'access-control-allow-origin': origin,
                'access-control-allow-credentials': 'true',
                vary: 'origin',
              }
            : {}),
        });
        response.end(JSON.stringify({
          message: `No local handler registered for ${request.method} ${requestUrl.pathname}`,
          service: 'local-api',
          code: 'LOCAL_ROUTE_NOT_FOUND',
          retryable: false,
        }));
        return;
      }

      const rawBody = await readRequestBody(request);
      const event = {
        version: '2.0',
        routeKey: `${request.method.toUpperCase()} ${matched.route.routePath}`,
        rawPath: requestUrl.pathname,
        rawQueryString: requestUrl.searchParams.toString(),
        headers: Object.fromEntries(Object.entries(request.headers).flatMap(([key, value]) => {
          if (Array.isArray(value)) {
            return [[key.toLowerCase(), value.join(',')]];
          }
          return value === undefined ? [] : [[key.toLowerCase(), value]];
        })),
        cookies: parseRequestCookies(request),
        queryStringParameters: toSingleValueQueryParams(requestUrl.searchParams),
        pathParameters: Object.keys(matched.pathParameters).length > 0 ? matched.pathParameters : undefined,
        requestContext: {
          http: {
            method: request.method.toUpperCase(),
            path: requestUrl.pathname,
            protocol: 'HTTP/1.1',
            sourceIp: request.socket.remoteAddress || '127.0.0.1',
            userAgent: request.headers['user-agent'] || '',
          },
          routeKey: `${request.method.toUpperCase()} ${matched.route.routePath}`,
          stage: '$default',
          timeEpoch: Date.now(),
          requestId: `${Date.now()}`,
          apiId: 'local-api',
        },
        body: rawBody,
        isBase64Encoded: false,
      };

      const lambdaResponse = await matched.route.handler(event);
      const statusCode = lambdaResponse.statusCode || 200;
      const headers = {
        ...(lambdaResponse.headers || {}),
        ...(lambdaResponse.cookies ? { 'set-cookie': lambdaResponse.cookies } : {}),
      };

      response.writeHead(statusCode, headers);
      response.end(lambdaResponse.isBase64Encoded ? Buffer.from(lambdaResponse.body || '', 'base64') : (lambdaResponse.body || ''));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected local API server error';
      const origin = getResponseOrigin(request);
      response.writeHead(500, {
        'content-type': 'application/json',
        ...(origin
          ? {
              'access-control-allow-origin': origin,
              'access-control-allow-credentials': 'true',
              vary: 'origin',
            }
          : {}),
      });
      response.end(JSON.stringify({
        message,
        service: 'local-api',
        code: 'LOCAL_API_SERVER_ERROR',
        retryable: false,
      }));
    }
  });

  server.listen(defaultPort, '127.0.0.1', () => {
    console.log(`Local API server listening on http://127.0.0.1:${defaultPort}`);
    console.log('[local-api] Watching AWS source files for changes...');
  });

  const shutdown = () => {
    shuttingDown = true;
    if (reloadTimer) {
      clearTimeout(reloadTimer);
    }
    stopWatching();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import dotenv from 'dotenv';
import { keepLiveStagingValues } from './lib/stagingParameterOverrides.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');
const deployEnv = (process.argv[2] || 'dev').trim();
const samconfigPath = path.join(repoRoot, 'aws', 'samconfig.toml');

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  return dotenv.parse(fs.readFileSync(filePath, 'utf8'));
}

const mergedEnv = {
  ...readEnvFile(path.join(repoRoot, '.env')),
  ...readEnvFile(path.join(repoRoot, '.env.local')),
  ...process.env,
};

function requireEnv(name) {
  const value = mergedEnv[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function getOptionalEnv(name) {
  const value = mergedEnv[name]?.trim();
  return value || '';
}

if (!fs.existsSync(samconfigPath)) {
  throw new Error('Missing aws/samconfig.toml. Copy aws/samconfig.toml.example first.');
}

const shopifyToken = getOptionalEnv('VITE_SHOPIFY_OAUTH_ACCESS_TOKEN') || getOptionalEnv('VITE_SHOPIFY_ADMIN_API_TOKEN');

function upsertParameterOverride(parameterOverrides, key, value) {
  const pattern = new RegExp(`${key}=[^ ]*`);
  if (pattern.test(parameterOverrides)) {
    return parameterOverrides.replace(pattern, `${key}=${value}`);
  }

  return `${parameterOverrides} ${key}=${value}`.trim();
}

const replacements = [
  ['AirtableApiKey', getOptionalEnv('VITE_AIRTABLE_API_KEY')],
  ['AirtableBaseId', getOptionalEnv('VITE_AIRTABLE_BASE_ID')],
  ['AllowedAirtableTableName', getOptionalEnv('VITE_AIRTABLE_TABLE_NAME')],
  ['AllowedAirtableViewId', getOptionalEnv('VITE_AIRTABLE_VIEW_ID')],
  ['AirtableUsersTableRef', getOptionalEnv('VITE_AIRTABLE_USERS_TABLE_REF')],
  ['AirtableUsersTableName', getOptionalEnv('VITE_AIRTABLE_USERS_TABLE_NAME')],
  ['AirtableApprovalTableRef', getOptionalEnv('VITE_AIRTABLE_APPROVAL_TABLE_REF')],
  ['AirtableApprovalTableName', getOptionalEnv('VITE_AIRTABLE_APPROVAL_TABLE_NAME')],
  ['AirtableShopifyApprovalTableRef', getOptionalEnv('VITE_AIRTABLE_SHOPIFY_APPROVAL_TABLE_REF')],
  ['AirtableShopifyApprovalTableName', getOptionalEnv('VITE_AIRTABLE_SHOPIFY_APPROVAL_TABLE_NAME')],
  ['AirtableCombinedListingsTableRef', getOptionalEnv('VITE_AIRTABLE_COMBINED_LISTINGS_TABLE_REF')],
  ['AirtableCombinedListingsTableName', getOptionalEnv('VITE_AIRTABLE_COMBINED_LISTINGS_TABLE_NAME')],
  ['ShopifyStoreDomain', getOptionalEnv('VITE_SHOPIFY_STORE_DOMAIN')],
  ['ShopifyAccessToken', shopifyToken],
  ['ShopifyInventoryLocationId', getOptionalEnv('VITE_SHOPIFY_INVENTORY_LOCATION_ID')],
  ['AppAllowedOrigins', getOptionalEnv('VITE_APP_ALLOWED_ORIGINS')],
  ['AppAuthCookieSameSite', getOptionalEnv('APP_AUTH_COOKIE_SAME_SITE')],
  ['AppAuthCookieSecureMode', getOptionalEnv('APP_AUTH_COOKIE_SECURE_MODE')],
  ['AppAuthCookieDomain', getOptionalEnv('APP_AUTH_COOKIE_DOMAIN')],
  ['JotformApiKey', requireEnv('VITE_JOTFORM_API_KEY')],
  ['JotformWebhookSecret', getOptionalEnv('JOTFORM_WEBHOOK_SECRET')],
  ['IntakeApiKey', getOptionalEnv('INTAKE_API_KEY')],
  ['IntakePublicEnabled', getOptionalEnv('INTAKE_PUBLIC_ENABLED') || 'false'],
  ['IntakePublicAllowedOrigins', getOptionalEnv('INTAKE_PUBLIC_ALLOWED_ORIGINS')],
  ['IntakePublicRateLimits', getOptionalEnv('INTAKE_PUBLIC_RATE_LIMITS')],
  ['IntakeAlertEmail', getOptionalEnv('INTAKE_ALERT_EMAIL')],
  ['GithubToken', getOptionalEnv('VITE_GITHUB_TOKEN')],
  ['OpenAiApiKey', getOptionalEnv('VITE_OPENAI_API_KEY')],
  ['AnthropicApiKey', getOptionalEnv('ANTHROPIC_API_KEY')],
  ['AnthropicModel', getOptionalEnv('ANTHROPIC_MODEL')],
  ['PageSpeedApiKey', getOptionalEnv('PAGESPEED_API_KEY')],
  ['PageSpeedConcurrency', getOptionalEnv('PAGESPEED_CONCURRENCY') || '3'],
  ['GoogleGmailAccessToken', getOptionalEnv('VITE_GOOGLE_GMAIL_ACCESS_TOKEN')],
  ['EbayEnv', getOptionalEnv('VITE_EBAY_ENV')],
  ['EbayClientId', getOptionalEnv('VITE_EBAY_CLIENT_ID')],
  ['EbayClientSecret', getOptionalEnv('VITE_EBAY_CLIENT_SECRET')],
  ['EbayRefreshToken', getOptionalEnv('VITE_EBAY_REFRESH_TOKEN')],
  ['EbayAuthHost', getOptionalEnv('VITE_EBAY_AUTH_HOST')],
  ['EbayAppScope', getOptionalEnv('VITE_EBAY_APP_SCOPE')],
  ['EbayLocationKey', getOptionalEnv('VITE_EBAY_LOCATION_KEY')],
  ['EbayLocationCountry', getOptionalEnv('VITE_EBAY_LOCATION_COUNTRY')],
  ['EbayLocationPostalCode', getOptionalEnv('VITE_EBAY_LOCATION_POSTAL_CODE')],
  ['EbayFulfillmentPolicyId', String(getOptionalEnv('VITE_EBAY_FULFILLMENT_POLICY_ID')).split(' ')[0]],
  ['EbayPaymentPolicyId', String(getOptionalEnv('VITE_EBAY_PAYMENT_POLICY_ID')).split(' ')[0]],
  ['EbayReturnPolicyId', String(getOptionalEnv('VITE_EBAY_RETURN_POLICY_ID')).split(' ')[0]],
  ['EbayListingApi', getOptionalEnv('VITE_EBAY_LISTING_API') || 'inventory'],
  // Webhook values. A non-VITE variable wins so staging and prod deploys can each target their own public URL.
  ['ShopifyWebhookSecret', getOptionalEnv('SHOPIFY_WEBHOOK_SECRET') || getOptionalEnv('VITE_SHOPIFY_WEBHOOK_SECRET') || getOptionalEnv('VITE_SHOPIFY_CLIENT_SECRET')],
  ['ShopifyWebhookBaseUrl', getOptionalEnv('SHOPIFY_WEBHOOK_BASE_URL') || getOptionalEnv('VITE_SHOPIFY_WEBHOOK_BASE_URL')],
  ['EbayWebhookSecret', getOptionalEnv('EBAY_WEBHOOK_SECRET') || getOptionalEnv('VITE_EBAY_WEBHOOK_SECRET')],
  ['EbayWebhookBaseUrl', getOptionalEnv('EBAY_WEBHOOK_BASE_URL') || getOptionalEnv('VITE_EBAY_WEBHOOK_BASE_URL')],
  ['EbayNotificationVerificationToken', getOptionalEnv('EBAY_NOTIFICATION_VERIFICATION_TOKEN') || getOptionalEnv('VITE_EBAY_NOTIFICATION_VERIFICATION_TOKEN')],
];

const sectionPattern = new RegExp(`(\\[${deployEnv}\\.deploy\\.parameters\\][\\s\\S]*?parameter_overrides = ")((?:[^"\\\\]|\\\\.)*)(")`);
const input = fs.readFileSync(samconfigPath, 'utf8');
const match = input.match(sectionPattern);

if (!match) {
  throw new Error(`Unable to locate [${deployEnv}.deploy.parameters] in aws/samconfig.toml`);
}

let parameterOverrides = match[2];
for (const [key, value] of replacements) {
  // Airtable is being retired; a missing local key must not blank the one already in samconfig.
  if (key === 'AirtableApiKey' && !value) continue;
  // Staging data lives under its own base; local .env.local points at the test base and must not overwrite it.
  if (deployEnv === 'staging' && /^(AirtableBaseId|Airtable.*Table(Ref|Name)|AllowedAirtable)/.test(key)) continue;
  parameterOverrides = upsertParameterOverride(parameterOverrides, key, value);
}

// Retired: the Airtable runtime (#35), and the intake origin secret, which the stack now generates (#108).
// The template no longer has these parameters, so a stale key would fail the deploy.
for (const key of ['DataBackend', 'DataBackendOverrides', 'AirtableWriteMode', 'AirtableOutboxSync', 'IntakePublicOriginSecret']) {
  parameterOverrides = parameterOverrides.replace(new RegExp(`(^|\\s)${key}=[^ ]*`, 'g'), '').trim();
}

if (deployEnv === 'staging') {
  // Pass --with-secrets only to change a secret on purpose; otherwise the deploy keeps the live ones.
  const templateYaml = fs.readFileSync(path.join(repoRoot, 'aws', 'template.yaml'), 'utf8');
  const result = keepLiveStagingValues(parameterOverrides, templateYaml, { withSecrets: process.argv.includes('--with-secrets') });
  parameterOverrides = result.parameterOverrides;
  console.log(`Left out, so staging keeps its live values: ${result.omitted.join(', ') || 'none'}`);
}

const output = input.replace(sectionPattern, (_match, before, _old, after) => `${before}${parameterOverrides}${after}`);
fs.writeFileSync(samconfigPath, output, 'utf8');

console.log(`Updated aws/samconfig.toml for ${deployEnv}.`);
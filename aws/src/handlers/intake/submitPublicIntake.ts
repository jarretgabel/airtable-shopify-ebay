import { randomUUID } from 'node:crypto';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { buildSubmissionFromIntakeFields, resolveIntakeFieldName } from '../../providers/jotform/fieldSubmission.js';
import { mapJotFormSubmissionToWorkflowItems } from '../../providers/jotform/workflowIngestMapper.js';
import { createIngestJotFormFieldsSubmission } from '../../providers/jotform/workflowIngest.js';
import { sendPublicIntakeVolumeAlert } from '../../providers/intake/publicIntakeAlert.js';
import {
  checkAndRecordPublicIntake,
  parsePublicIntakeLimits,
  toLimitError,
} from '../../providers/intake/publicRateLimits.js';
import { JOTFORM_PICTURE_FIELD_NAMES, JOTFORM_SELLER_FIELDS } from '../../shared/contracts/jotformIntakeFields.js';
import { getStatusCode, HttpError } from '../../shared/errors.js';
import { jsonError, jsonOk, requireJsonBody } from '../../shared/http.js';
import { logError, logInfo } from '../../shared/logging.js';
import { getOptionalSecret } from '../../shared/secrets.js';
import { decodedBodyBytes, readClientIp, readHeader, secretsMatch } from './intakeRequest.js';

// Public intake for the stereobuyers.com form. The form posts through the site's CloudFront
// distribution (same origin), which adds a secret header and runs WAF before requests get here.
// Responses carry no CORS headers on purpose. See docs/used-gear-workflow/intake-api.md.

const PUBLIC_FORM_ID = 'stereobuyers-web';
const MAX_BODY_BYTES = 64 * 1024;
const MIN_FILL_MS = 3000;
const MAX_FILL_MS = 24 * 60 * 60 * 1000;
export const HONEYPOT_FIELD = 'website';
const PICTURE_FIELDS = new Set<string>(JOTFORM_PICTURE_FIELD_NAMES);
const GENERIC_FAILURE = 'Something went wrong sending your submission. Please try again, or call or email us.';

function fail(statusCode: number, message: string, code: string, retryable = false): HttpError {
  return new HttpError(statusCode, message, { service: 'intake', code, retryable });
}

function requirePublicIntakeReady(): { originSecret: string; allowedOrigins: string[] } {
  const originSecret = getOptionalSecret('INTAKE_PUBLIC_ORIGIN_SECRET');
  const allowedOrigins = (getOptionalSecret('INTAKE_PUBLIC_ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);
  if (getOptionalSecret('INTAKE_PUBLIC_ENABLED') !== 'true' || !originSecret || allowedOrigins.length === 0) {
    throw fail(503, 'Online submissions are unavailable right now. Please call or email us.', 'INTAKE_PUBLIC_DISABLED');
  }
  return { originSecret, allowedOrigins };
}

function requireTrustedRequest(event: APIGatewayProxyEventV2, originSecret: string, allowedOrigins: string[]): void {
  // Only CloudFront knows the secret, so calls straight to the API Gateway URL (skipping WAF) fail.
  const providedSecret = readHeader(event, 'x-intake-origin-secret');
  if (!providedSecret || !secretsMatch(providedSecret, originSecret)) {
    throw fail(403, 'Forbidden.', 'INTAKE_PUBLIC_FORBIDDEN');
  }

  const origin = readHeader(event, 'origin').replace(/\/+$/, '').toLowerCase();
  if (!origin || !allowedOrigins.includes(origin)) {
    throw fail(403, 'Forbidden.', 'INTAKE_PUBLIC_ORIGIN_FORBIDDEN');
  }

  if (decodedBodyBytes(event) > MAX_BODY_BYTES) {
    throw fail(413, 'Your submission is too large. Please shorten it and try again.', 'INTAKE_PUBLIC_TOO_LARGE');
  }
}

interface PublicBody {
  fields?: unknown;
  startedAt?: unknown;
  [HONEYPOT_FIELD]?: unknown;
}

// Returns a reason when the submission looks automated. These get a normal-looking success so bots don't adapt.
export function detectBotTrap(body: PublicBody, now: number): string | null {
  const honeypot = body[HONEYPOT_FIELD];
  if (typeof honeypot === 'string' ? honeypot.trim() !== '' : honeypot !== undefined && honeypot !== null) {
    return 'honeypot';
  }

  const elapsed = now - Number(body.startedAt);
  if (elapsed < MIN_FILL_MS) return 'too_fast';
  if (elapsed > MAX_FILL_MS) return 'stale_form';
  return null;
}

function rejectPictures(fields: Record<string, unknown>): void {
  const hasPictures = Object.entries(fields).some(([key, value]) => {
    const name = resolveIntakeFieldName(key);
    return name !== undefined && PICTURE_FIELDS.has(name) && value !== null && value !== undefined && value !== '';
  });
  if (hasPictures) {
    throw fail(400, 'Photo uploads are not available yet.', 'INTAKE_PUBLIC_PICTURES_NOT_SUPPORTED');
  }
}

function readEmail(fields: Record<string, unknown>): string | undefined {
  const entry = Object.entries(fields).find(([key]) => resolveIntakeFieldName(key) === JOTFORM_SELLER_FIELDS.email);
  return typeof entry?.[1] === 'string' && entry[1].trim() ? entry[1] : undefined;
}

interface SubmitPublicIntakeDependencies {
  now?: () => number;
  checkAndRecord?: typeof checkAndRecordPublicIntake;
  ingestFieldsSubmission?: ReturnType<typeof createIngestJotFormFieldsSubmission>;
  sendVolumeAlert?: typeof sendPublicIntakeVolumeAlert;
}

export function createHandler(dependencies: SubmitPublicIntakeDependencies = {}) {
  const now = dependencies.now ?? Date.now;
  const checkAndRecord = dependencies.checkAndRecord ?? checkAndRecordPublicIntake;
  const ingest = dependencies.ingestFieldsSubmission ?? createIngestJotFormFieldsSubmission();
  const sendVolumeAlert = dependencies.sendVolumeAlert ?? sendPublicIntakeVolumeAlert;

  return async function submitPublicIntakeHandler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
    try {
      const { originSecret, allowedOrigins } = requirePublicIntakeReady();
      requireTrustedRequest(event, originSecret, allowedOrigins);

      const body = requireJsonBody<PublicBody>(event, 'intake', 'INTAKE_INVALID_JSON');
      if (!body || typeof body !== 'object' || typeof body.startedAt !== 'number') {
        throw fail(400, 'Please reload the page and try again.', 'INTAKE_PUBLIC_INVALID_FORM');
      }

      const trap = detectBotTrap(body, now());
      if (trap) {
        logInfo('Public intake submission trapped', { code: 'INTAKE_PUBLIC_TRAPPED', reason: trap });
        return jsonOk({ received: true, reference: `api-${randomUUID()}` });
      }

      const fields = body.fields && typeof body.fields === 'object' && !Array.isArray(body.fields)
        ? body.fields as Record<string, unknown>
        : {};
      rejectPictures(fields);

      // No client submissionId: the server always generates one, so nobody can target an existing row.
      const { submission, ignoredFields } = buildSubmissionFromIntakeFields({ formId: PUBLIC_FORM_ID, fields: body.fields });
      if (mapJotFormSubmissionToWorkflowItems(submission).length === 0) {
        throw fail(400, 'Please add at least one item with a brand or model.', 'INTAKE_NO_ITEMS');
      }

      const limits = parsePublicIntakeLimits(getOptionalSecret('INTAKE_PUBLIC_RATE_LIMITS'));
      const decision = await checkAndRecord(
        { ip: readClientIp(event), email: readEmail(fields) },
        { limits, hashKey: originSecret },
      );
      if (!decision.allowed && decision.reason) {
        logInfo('Public intake submission rate limited', { code: 'INTAKE_PUBLIC_RATE_LIMITED', reason: decision.reason });
        throw toLimitError(decision.reason);
      }
      if (decision.alert) {
        await sendVolumeAlert(limits.alertHour);
      }

      const result = await ingest(submission, { createOnly: true });
      logInfo('Ingested public intake submission into workflow', {
        submissionId: result.submissionId,
        itemCount: result.items.length,
        ignoredFieldCount: ignoredFields.length,
      });
      return jsonOk({ received: true, reference: result.submissionId });
    } catch (error) {
      const statusCode = getStatusCode(error);
      const isExpected = error instanceof HttpError
        && (statusCode < 500 || error.code === 'INTAKE_BUSY' || error.code === 'INTAKE_PUBLIC_DISABLED');
      if (!isExpected) {
        logError('Public intake submission failed', error);
        return jsonError(statusCode, { message: GENERIC_FAILURE, service: 'intake', code: 'INTAKE_PUBLIC_FAILED', retryable: true });
      }
      const expected = error as HttpError;
      logInfo('Public intake submission rejected', { code: expected.code, statusCode });
      return jsonError(statusCode, { message: expected.message, service: 'intake', code: expected.code, retryable: expected.retryable });
    }
  };
}

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  return createHandler()(event);
}

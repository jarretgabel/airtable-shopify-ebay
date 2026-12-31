import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { getStatusCode, HttpError } from '../../shared/errors.js';
import { jsonError, requireJsonBody } from '../../shared/http.js';
import { logError, logInfo } from '../../shared/logging.js';
import { getOptionalSecret } from '../../shared/secrets.js';
import { decodedBodyBytes, readHeader, secretsMatch } from './intakeRequest.js';

// Checks shared by the public intake routes (submissions and photo uploads).
// See docs/used-gear-workflow/intake-api.md.

const MAX_BODY_BYTES = 64 * 1024;
const MIN_FILL_MS = 3000;
const MAX_FILL_MS = 24 * 60 * 60 * 1000;
const HONEYPOT_FIELD = 'website';
const EXPECTED_SERVER_CODES = new Set(['INTAKE_BUSY', 'INTAKE_PUBLIC_DISABLED', 'INTAKE_UPLOADS_UNAVAILABLE']);

export interface PublicIntakeBody {
  fields?: unknown;
  photos?: unknown;
  documents?: unknown;
  startedAt?: unknown;
  [HONEYPOT_FIELD]?: unknown;
}

export function publicIntakeError(statusCode: number, message: string, code: string, retryable = false): HttpError {
  return new HttpError(statusCode, message, { service: 'intake', code, retryable });
}

function requirePublicIntakeReady(): { originSecret: string; allowedOrigins: string[] } {
  const originSecret = getOptionalSecret('INTAKE_PUBLIC_ORIGIN_SECRET');
  const allowedOrigins = (getOptionalSecret('INTAKE_PUBLIC_ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);
  if (getOptionalSecret('INTAKE_PUBLIC_ENABLED') !== 'true' || !originSecret || allowedOrigins.length === 0) {
    throw publicIntakeError(503, 'Online submissions are unavailable right now. Please call or email us.', 'INTAKE_PUBLIC_DISABLED');
  }
  return { originSecret, allowedOrigins };
}

/** Checks the switch, origin secret, origin and size, then parses the body. Returns the secret, which also keys the IP hashes. */
export function readPublicIntakeRequest(event: APIGatewayProxyEventV2): { body: PublicIntakeBody; hashKey: string } {
  const { originSecret, allowedOrigins } = requirePublicIntakeReady();

  // Only CloudFront knows the secret, so calls straight to the API Gateway URL (skipping WAF) fail.
  const providedSecret = readHeader(event, 'x-intake-origin-secret');
  if (!providedSecret || !secretsMatch(providedSecret, originSecret)) {
    throw publicIntakeError(403, 'Forbidden.', 'INTAKE_PUBLIC_FORBIDDEN');
  }

  const origin = readHeader(event, 'origin').replace(/\/+$/, '').toLowerCase();
  if (!origin || !allowedOrigins.includes(origin)) {
    throw publicIntakeError(403, 'Forbidden.', 'INTAKE_PUBLIC_ORIGIN_FORBIDDEN');
  }

  if (decodedBodyBytes(event) > MAX_BODY_BYTES) {
    throw publicIntakeError(413, 'Your submission is too large. Please shorten it and try again.', 'INTAKE_PUBLIC_TOO_LARGE');
  }

  const body = requireJsonBody<PublicIntakeBody>(event, 'intake', 'INTAKE_INVALID_JSON');
  if (!body || typeof body !== 'object' || typeof body.startedAt !== 'number') {
    throw publicIntakeError(400, 'Please reload the page and try again.', 'INTAKE_PUBLIC_INVALID_FORM');
  }
  return { body, hashKey: originSecret };
}

/** A reason when the request looks automated, otherwise null. */
export function detectBotTrap(body: PublicIntakeBody, now: number): string | null {
  const honeypot = body[HONEYPOT_FIELD];
  if (typeof honeypot === 'string' ? honeypot.trim() !== '' : honeypot !== undefined && honeypot !== null) {
    return 'honeypot';
  }

  const elapsed = now - Number(body.startedAt);
  // startedAt comes from the seller's own clock. If that runs ahead of ours it looks like the future, so don't drop a real request.
  if (elapsed >= 0 && elapsed < MIN_FILL_MS) return 'too_fast';
  if (elapsed > MAX_FILL_MS) return 'stale_form';
  return null;
}

/** Friendly errors pass through; anything unexpected is logged and replaced with a generic message. */
export function toPublicIntakeErrorResponse(error: unknown, options: { label: string; message: string; code: string }): APIGatewayProxyResultV2 {
  const statusCode = getStatusCode(error);
  if (error instanceof HttpError && (statusCode < 500 || EXPECTED_SERVER_CODES.has(error.code))) {
    logInfo(`${options.label} rejected`, { code: error.code, statusCode });
    return jsonError(statusCode, { message: error.message, service: 'intake', code: error.code, retryable: error.retryable });
  }
  logError(`${options.label} failed`, error);
  return jsonError(statusCode, { message: options.message, service: 'intake', code: options.code, retryable: true });
}

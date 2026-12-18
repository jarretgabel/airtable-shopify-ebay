import { createHmac } from 'node:crypto';
import { HttpError } from '../../shared/errors.js';
import { logError } from '../../shared/logging.js';

export interface PublicIntakeLimits {
  ipHour: number;
  ipDay: number;
  emailDay: number;
  alertHour: number;
  pauseHour: number;
}

// Loose by design: real traffic is 5-10 submissions an hour, so these only catch abuse.
// 0 turns a limit off.
export const DEFAULT_PUBLIC_INTAKE_LIMITS: PublicIntakeLimits = {
  ipHour: 10,
  ipDay: 30,
  emailDay: 6,
  alertHour: 30,
  pauseHour: 300,
};

export interface PublicIntakeCounts {
  ipHour: number;
  ipDay: number;
  emailDay: number;
  siteHour: number;
}

export type PublicIntakeLimitReason = 'ip_hour' | 'ip_day' | 'email_day' | 'site_paused';

export interface PublicIntakeDecision {
  allowed: boolean;
  reason: PublicIntakeLimitReason | null;
  // True for the one submission that takes the site-wide hourly count to the alert threshold.
  alert: boolean;
}

interface SharedPool {
  query: (text: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>;
}

// Parses "ipHour=10,ipDay=30,emailDay=6,alertHour=30,pauseHour=300"; unknown or bad entries keep the default.
export function parsePublicIntakeLimits(raw: string | undefined): PublicIntakeLimits {
  const limits = { ...DEFAULT_PUBLIC_INTAKE_LIMITS };
  for (const entry of (raw ?? '').split(',')) {
    const [key, value] = entry.split('=').map((part) => part?.trim());
    const parsed = Number(value);
    if (key && key in limits && value !== '' && Number.isInteger(parsed) && parsed >= 0) {
      limits[key as keyof PublicIntakeLimits] = parsed;
    }
  }
  return limits;
}

function over(count: number, limit: number): boolean {
  return limit > 0 && count >= limit;
}

export function decidePublicIntake(counts: PublicIntakeCounts, limits: PublicIntakeLimits): PublicIntakeDecision {
  const reason: PublicIntakeLimitReason | null = over(counts.siteHour, limits.pauseHour)
    ? 'site_paused'
    : over(counts.ipHour, limits.ipHour)
      ? 'ip_hour'
      : over(counts.ipDay, limits.ipDay)
        ? 'ip_day'
        : over(counts.emailDay, limits.emailDay)
          ? 'email_day'
          : null;

  return {
    allowed: reason === null,
    reason,
    alert: reason === null && limits.alertHour > 0 && counts.siteHour + 1 === limits.alertHour,
  };
}

export function hashIdentifier(value: string, key: string): string {
  return createHmac('sha256', key).update(value.trim().toLowerCase()).digest('hex');
}

export function toLimitError(reason: PublicIntakeLimitReason): HttpError {
  if (reason === 'site_paused') {
    return new HttpError(503, "We're receiving an unusual number of submissions right now. Please try again in a little while, or call or email us.", {
      service: 'intake',
      code: 'INTAKE_BUSY',
      retryable: true,
    });
  }

  return new HttpError(429, "We've received several submissions from you recently. Please try again later, or call or email us.", {
    service: 'intake',
    code: 'INTAKE_RATE_LIMITED',
    retryable: true,
  });
}

async function defaultPool(): Promise<SharedPool | null> {
  if (!process.env.DATABASE_URL) return null;
  const { getPostgresPool } = await import('../../db/pool.js');
  return getPostgresPool();
}

export interface PublicIntakeIdentity {
  ip: string;
  email?: string;
}

/**
 * Checks the limits and records the submission when it's allowed. Fails open: if the database is
 * unavailable the submission is allowed (WAF and the API Gateway route limit still apply).
 */
export async function checkAndRecordPublicIntake(
  identity: PublicIntakeIdentity,
  options: { limits: PublicIntakeLimits; hashKey: string; pool?: SharedPool | null },
): Promise<PublicIntakeDecision> {
  const ipHash = hashIdentifier(identity.ip, options.hashKey);
  const emailHash = identity.email ? hashIdentifier(identity.email, options.hashKey) : null;

  try {
    const db = options.pool === undefined ? await defaultPool() : options.pool;
    if (!db) {
      return { allowed: true, reason: null, alert: false };
    }

    const { rows } = await db.query(
      `SELECT count(*) FILTER (WHERE ip_hash = $1 AND at > now() - interval '1 hour')::int AS ip_hour,
              count(*) FILTER (WHERE ip_hash = $1)::int AS ip_day,
              count(*) FILTER (WHERE $2::text IS NOT NULL AND email_hash = $2)::int AS email_day,
              count(*) FILTER (WHERE at > now() - interval '1 hour')::int AS site_hour
         FROM intake_public_events WHERE at > now() - interval '24 hours'`,
      [ipHash, emailHash],
    );
    const counts: PublicIntakeCounts = {
      ipHour: Number(rows[0]?.ip_hour ?? 0),
      ipDay: Number(rows[0]?.ip_day ?? 0),
      emailDay: Number(rows[0]?.email_day ?? 0),
      siteHour: Number(rows[0]?.site_hour ?? 0),
    };

    const decision = decidePublicIntake(counts, options.limits);
    if (decision.allowed) {
      await db.query('INSERT INTO intake_public_events (ip_hash, email_hash) VALUES ($1, $2)', [ipHash, emailHash]);
      await db.query(`DELETE FROM intake_public_events WHERE at < now() - interval '2 days'`);
    }
    return decision;
  } catch (error) {
    logError('Public intake rate limit check failed; allowing the submission', error);
    return { allowed: true, reason: null, alert: false };
  }
}

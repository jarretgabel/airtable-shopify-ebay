import { HttpError } from '../../shared/errors.js';
import { hashIdentifier } from './publicRateLimits.js';

// Documents count as photos here. Loose by design: a full submission is 40 photos and 5 documents. The site-wide cap keeps storage costs small if someone abuses the links.
const MAX_PHOTOS_PER_IP_PER_DAY = 200;
const MAX_PHOTOS_SITE_PER_DAY = 2000;

interface Pool {
  query: (text: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>;
}

export function uploadsUnavailable(): HttpError {
  return new HttpError(503, "Files can't be uploaded right now. You can remove them and send your request without them.", {
    service: 'intake',
    code: 'INTAKE_UPLOADS_UNAVAILABLE',
    retryable: true,
  });
}

async function defaultPool(): Promise<Pool | null> {
  if (!process.env.DATABASE_URL) return null;
  const { getPostgresPool } = await import('../../db/pool.js');
  return getPostgresPool();
}

/** Counts the photos and throws when over a limit. Unlike submissions this fails closed: a link lets a stranger store files. */
export async function reservePhotoUploads(ip: string, photos: number, options: { hashKey: string; pool?: Pool | null }): Promise<void> {
  const db = options.pool === undefined ? await defaultPool() : options.pool;
  if (!db) throw uploadsUnavailable();

  const ipHash = hashIdentifier(ip, options.hashKey);
  const { rows } = await db.query(
    `SELECT coalesce(sum(photos) FILTER (WHERE ip_hash = $1), 0)::int AS ip_day, coalesce(sum(photos), 0)::int AS site_day
       FROM intake_photo_upload_events WHERE at > now() - interval '24 hours'`,
    [ipHash],
  );
  if (Number(rows[0]?.site_day ?? 0) + photos > MAX_PHOTOS_SITE_PER_DAY) throw uploadsUnavailable();
  if (Number(rows[0]?.ip_day ?? 0) + photos > MAX_PHOTOS_PER_IP_PER_DAY) {
    throw new HttpError(429, "You've uploaded a lot of files today. You can remove them and send your request without them, or email them to us.", {
      service: 'intake',
      code: 'INTAKE_RATE_LIMITED',
      retryable: true,
    });
  }

  await db.query('INSERT INTO intake_photo_upload_events (ip_hash, photos) VALUES ($1, $2)', [ipHash, photos]);
  await db.query(`DELETE FROM intake_photo_upload_events WHERE at < now() - interval '2 days'`);
}

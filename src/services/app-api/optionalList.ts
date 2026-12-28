import { AppApiHttpError } from './errors';
import { getJson } from './http';

/** A list whose route may not exist yet: a 404 means "not set up" (`ready` false), and any other error is a real one. */
export async function listOr404<T>(path: string, key: string): Promise<{ ready: boolean; rows: T[] }> {
  try {
    return { ready: true, rows: (await getJson<Record<string, T[]>>(path))[key] ?? [] };
  } catch (error) {
    if (error instanceof AppApiHttpError && error.statusCode === 404) return { ready: false, rows: [] };
    throw error;
  }
}

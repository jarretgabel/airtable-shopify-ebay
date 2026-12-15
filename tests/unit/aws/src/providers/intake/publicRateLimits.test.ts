import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PUBLIC_INTAKE_LIMITS,
  checkAndRecordPublicIntake,
  decidePublicIntake,
  hashIdentifier,
  parsePublicIntakeLimits,
} from '../../../../../../aws/src/providers/intake/publicRateLimits.js';

const zero = { ipHour: 0, ipDay: 0, emailDay: 0, siteHour: 0 };

test('limits parse from a compact string and keep defaults for bad entries', () => {
  assert.deepEqual(parsePublicIntakeLimits(undefined), DEFAULT_PUBLIC_INTAKE_LIMITS);
  assert.deepEqual(parsePublicIntakeLimits('ipHour=20, pauseHour=0, emailDay=abc, bogus=5, ipDay=-1'), {
    ...DEFAULT_PUBLIC_INTAKE_LIMITS,
    ipHour: 20,
    pauseHour: 0,
  });
});

test('decisions block at each limit, pause site-wide first, and alert once at the threshold', () => {
  const limits = DEFAULT_PUBLIC_INTAKE_LIMITS;
  assert.deepEqual(decidePublicIntake(zero, limits), { allowed: true, reason: null, alert: false });
  assert.equal(decidePublicIntake({ ...zero, ipHour: 10 }, limits).reason, 'ip_hour');
  assert.equal(decidePublicIntake({ ...zero, ipHour: 9 }, limits).allowed, true);
  assert.equal(decidePublicIntake({ ...zero, ipDay: 30 }, limits).reason, 'ip_day');
  assert.equal(decidePublicIntake({ ...zero, emailDay: 6 }, limits).reason, 'email_day');
  assert.equal(decidePublicIntake({ ipHour: 50, ipDay: 50, emailDay: 50, siteHour: 300 }, limits).reason, 'site_paused');
  assert.equal(decidePublicIntake({ ...zero, siteHour: 29 }, limits).alert, true);
  assert.equal(decidePublicIntake({ ...zero, siteHour: 30 }, limits).alert, false);
  // 0 turns a limit off.
  assert.equal(decidePublicIntake({ ...zero, siteHour: 5000 }, { ...limits, pauseHour: 0 }).allowed, true);
});

test('identifiers are stored as keyed hashes, case-insensitive', () => {
  assert.equal(hashIdentifier(' Pat@Example.com ', 'k'), hashIdentifier('pat@example.com', 'k'));
  assert.notEqual(hashIdentifier('pat@example.com', 'k'), hashIdentifier('pat@example.com', 'other'));
  assert.doesNotMatch(hashIdentifier('203.0.113.5', 'k'), /203/);
});

function fakePool(counts: Record<string, number>, options: { failOn?: string } = {}) {
  const queries: string[] = [];
  return {
    queries,
    pool: {
      query: async (text: string) => {
        queries.push(text.trim().split(/\s+/)[0]);
        if (options.failOn && text.includes(options.failOn)) throw new Error('db down');
        return { rows: [counts] };
      },
    },
  };
}

test('allowed submissions are recorded and old rows pruned; blocked ones are not recorded', async () => {
  const options = { limits: DEFAULT_PUBLIC_INTAKE_LIMITS, hashKey: 'k' };
  const open = fakePool({ ip_hour: 0, ip_day: 0, email_day: 0, site_hour: 0 });
  assert.equal((await checkAndRecordPublicIntake({ ip: '1.2.3.4', email: 'a@b.co' }, { ...options, pool: open.pool })).allowed, true);
  assert.deepEqual(open.queries, ['SELECT', 'INSERT', 'DELETE']);

  const blocked = fakePool({ ip_hour: 10, ip_day: 10, email_day: 0, site_hour: 10 });
  const decision = await checkAndRecordPublicIntake({ ip: '1.2.3.4' }, { ...options, pool: blocked.pool });
  assert.deepEqual([decision.allowed, decision.reason], [false, 'ip_hour']);
  assert.deepEqual(blocked.queries, ['SELECT']);
});

test('the limiter fails open when the database is missing or errors', async () => {
  const options = { limits: DEFAULT_PUBLIC_INTAKE_LIMITS, hashKey: 'k' };
  assert.equal((await checkAndRecordPublicIntake({ ip: '1.2.3.4' }, { ...options, pool: null })).allowed, true);
  const broken = fakePool({}, { failOn: 'SELECT' });
  assert.equal((await checkAndRecordPublicIntake({ ip: '1.2.3.4' }, { ...options, pool: broken.pool })).allowed, true);
});

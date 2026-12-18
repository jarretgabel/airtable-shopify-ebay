import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../../../../../../aws/src/shared/errors.js';
import { authUserDependencies, clearAuthUserLookupCache, ensureSampleAuthUsers, findAuthUserByEmail, findAuthUserById, updateAuthUserPassword, type AuthUserRecord } from '../../../../../../aws/src/providers/auth/users.js';
import { APP_PAGES, normalizeAllowedPages, type UserRole } from '../../../../../../aws/src/shared/appPages.js';
import { parseStoredPasswordField, serializePasswordField } from '../../../../../../aws/src/providers/auth/passwords.js';

const hashedPasswordState = {
  scheme: 'pbkdf2-sha256',
  salt: 'test-salt',
  hash: 'test-hash',
  iterations: 210000,
} as const;

const baseUser: AuthUserRecord = {
  id: 'user-1',
  airtableRecordId: 'rec123',
  email: 'admin@example.com',
  role: 'admin',
  passwordState: hashedPasswordState,
  mustChangePassword: true,
  allowedPages: [],
};

function sampleAllowedPages(role: UserRole) {
  return normalizeAllowedPages([...APP_PAGES], role);
}

function samplePasswordState(password: string) {
  return parseStoredPasswordField(serializePasswordField(password, false));
}

test('updateAuthUserPassword retries without MustChangePassword when Airtable schema omits that field', async () => {
  const calls: Array<{ source: string; recordId: string; fields: Record<string, unknown>; options: { typecast?: boolean } }> = [];
  const original = authUserDependencies.updateConfiguredRecord;

  authUserDependencies.updateConfiguredRecord = async (source, recordId, fields, options = {}) => {
    calls.push({ source, recordId, fields, options });

    if (calls.length === 1) {
      throw new HttpError(422, 'Unknown field name: "MustChangePassword"', {
        service: 'airtable',
        code: 'AIRTABLE_HTTP_ERROR',
        retryable: false,
      });
    }

    return {
      id: recordId,
      fields,
      createdTime: new Date().toISOString(),
    };
  };

  try {
    await updateAuthUserPassword(baseUser, 'NextPassword!123', true);
  } finally {
    authUserDependencies.updateConfiguredRecord = original;
  }

  assert.equal(calls.length, 2);
  const firstCall = calls[0];
  const secondCall = calls[1];
  assert.ok(firstCall);
  assert.ok(secondCall);
  assert.equal(firstCall.source, 'users');
  assert.equal(firstCall.recordId, 'rec123');
  assert.equal(firstCall.options.typecast, true);
  assert.equal('MustChangePassword' in firstCall.fields, true);
  assert.equal('Password' in firstCall.fields, true);
  assert.equal(secondCall.source, 'users');
  assert.equal(secondCall.recordId, 'rec123');
  assert.equal(secondCall.options.typecast, true);
  assert.equal('MustChangePassword' in secondCall.fields, false);
  assert.equal('Password' in secondCall.fields, true);
});

test('updateAuthUserPassword rethrows unrelated Airtable write errors', async () => {
  const original = authUserDependencies.updateConfiguredRecord;

  authUserDependencies.updateConfiguredRecord = async () => {
    throw new HttpError(422, 'Unknown field name: "Password"', {
      service: 'airtable',
      code: 'AIRTABLE_HTTP_ERROR',
      retryable: false,
    });
  };

  try {
    await assert.rejects(
      updateAuthUserPassword(baseUser, 'NextPassword!123', true),
      (error: unknown) => error instanceof HttpError && error.message === 'Unknown field name: "Password"',
    );
  } finally {
    authUserDependencies.updateConfiguredRecord = original;
  }
});

test('findAuthUserByEmail tries the exact-match projected lookup before the lowercase fallback', async () => {
  const original = authUserDependencies.getConfiguredRecords;
  const calls: Array<{ source: string; options?: { fields?: string[]; filterByFormula?: string } }> = [];

  authUserDependencies.getConfiguredRecords = async (source, options = {}) => {
    calls.push({ source, options });
    return calls.length === 1
      ? [{
          id: 'rec-dev',
          createdTime: new Date().toISOString(),
          fields: {
            'User Id': 'u-dev',
            Name: 'Devon Developer',
            Email: 'developer@example.com',
            Role: 'developer',
            Password: 'Developer123!',
            MustChangePassword: false,
            'Allowed Pages': 'dashboard',
          },
        }]
      : [];
  };

  try {
    const user = await findAuthUserByEmail('Developer@Example.com');
    assert.equal(user?.email, 'developer@example.com');
  } finally {
    authUserDependencies.getConfiguredRecords = original;
  }

  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.source, 'users');
  assert.deepEqual(calls[0]?.options?.fields, ['User Id', 'Name', 'Email', 'Role', 'Password', 'MustChangePassword', 'Allowed Pages']);
  assert.equal(calls[0]?.options?.filterByFormula, '{Email} = "developer@example.com"');
});

test('findAuthUserByEmail falls back when the projected lookup returns no exact match', async () => {
  clearAuthUserLookupCache();
  const original = authUserDependencies.getConfiguredRecords;
  const calls: Array<{ source: string; options?: { fields?: string[]; filterByFormula?: string } }> = [];

  authUserDependencies.getConfiguredRecords = async (source, options = {}) => {
    calls.push({ source, options });
    return calls.length === 2
      ? [{
          id: 'rec-dev',
          createdTime: new Date().toISOString(),
          fields: {
            'User Id': 'u-dev',
            Name: 'Devon Developer',
            Email: 'Developer@Example.com',
            Role: 'developer',
            Password: 'Developer123!',
            MustChangePassword: false,
            'Allowed Pages': 'dashboard',
          },
        }]
      : [];
  };

  try {
    const user = await findAuthUserByEmail('developer@example.com');
    assert.equal(user?.email, 'developer@example.com');
  } finally {
    authUserDependencies.getConfiguredRecords = original;
  }

  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.options?.filterByFormula, '{Email} = "developer@example.com"');
  assert.equal(calls[1]?.options?.filterByFormula, 'LOWER({Email}) = "developer@example.com"');
  clearAuthUserLookupCache();
});

test('findAuthUserByEmail retries without projected fields when Airtable rejects them', async () => {
  clearAuthUserLookupCache();
  const original = authUserDependencies.getConfiguredRecords;
  const calls: Array<{ source: string; options?: { fields?: string[]; filterByFormula?: string } }> = [];

  authUserDependencies.getConfiguredRecords = async (source, options = {}) => {
    calls.push({ source, options });
    if (calls.length === 1) {
      throw new HttpError(422, 'Unknown field name: "MustChangePassword"', {
        service: 'airtable',
        code: 'AIRTABLE_HTTP_ERROR',
        retryable: false,
      });
    }

    return [{
      id: 'rec-dev',
      createdTime: new Date().toISOString(),
      fields: {
        'User Id': 'u-dev',
        Name: 'Devon Developer',
        Email: 'developer@example.com',
        Role: 'developer',
        Password: 'Developer123!',
        'Allowed Pages': 'dashboard',
      },
    }];
  };

  try {
    const user = await findAuthUserByEmail('developer@example.com');
    assert.equal(user?.email, 'developer@example.com');
  } finally {
    authUserDependencies.getConfiguredRecords = original;
  }

  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0]?.options?.fields, ['User Id', 'Name', 'Email', 'Role', 'Password', 'MustChangePassword', 'Allowed Pages']);
  assert.equal(calls[1]?.options?.fields, undefined);
  clearAuthUserLookupCache();
});

test('findAuthUserByEmail serves successive lookups from the in-memory cache', async () => {
  clearAuthUserLookupCache();
  const original = authUserDependencies.getConfiguredRecords;
  let callCount = 0;

  authUserDependencies.getConfiguredRecords = async () => {
    callCount += 1;
    return [{
      id: 'rec-dev',
      createdTime: new Date().toISOString(),
      fields: {
        'User Id': 'u-dev',
        Name: 'Devon Developer',
        Email: 'developer@example.com',
        Role: 'developer',
        Password: 'Developer123!',
        MustChangePassword: false,
        'Allowed Pages': 'dashboard',
      },
    }];
  };

  try {
    const first = await findAuthUserByEmail('developer@example.com');
    const second = await findAuthUserByEmail('developer@example.com');

    assert.equal(first?.email, 'developer@example.com');
    assert.equal(second?.email, 'developer@example.com');
  } finally {
    authUserDependencies.getConfiguredRecords = original;
    clearAuthUserLookupCache();
  }

  assert.equal(callCount, 1);
});

test('findAuthUserById shares the cache with the email lookup', async () => {
  clearAuthUserLookupCache();
  const original = authUserDependencies.getConfiguredRecords;
  let callCount = 0;

  authUserDependencies.getConfiguredRecords = async () => {
    callCount += 1;
    return [{
      id: 'rec-dev',
      createdTime: new Date().toISOString(),
      fields: {
        'User Id': 'u-dev',
        Name: 'Devon Developer',
        Email: 'developer@example.com',
        Role: 'developer',
        Password: 'Developer123!',
        MustChangePassword: false,
        'Allowed Pages': 'dashboard',
      },
    }];
  };

  try {
    const byEmail = await findAuthUserByEmail('developer@example.com');
    const byId = await findAuthUserById('u-dev');

    assert.equal(byEmail?.id, 'u-dev');
    assert.equal(byId?.email, 'developer@example.com');
  } finally {
    authUserDependencies.getConfiguredRecords = original;
    clearAuthUserLookupCache();
  }

  assert.equal(callCount, 1);
});

test('ensureSampleAuthUsers creates missing developer, tester, and photographer users', async () => {
  const originalCreate = authUserDependencies.createConfiguredRecord;
  const calls: Array<{ source: string; fields: Record<string, unknown>; options: { typecast?: boolean } }> = [];

  authUserDependencies.createConfiguredRecord = async (source, fields, options = {}) => {
    calls.push({ source, fields, options });
    return {
      id: `rec-${calls.length}`,
      fields,
      createdTime: new Date().toISOString(),
    };
  };

  try {
    await ensureSampleAuthUsers([{ ...baseUser, email: 'admin@example.com' }]);
  } finally {
    authUserDependencies.createConfiguredRecord = originalCreate;
  }

  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map((call) => call.source), ['users', 'users', 'users']);
  assert.deepEqual(calls.map((call) => call.fields['Email']), ['developer@example.com', 'tester@example.com', 'photographer@example.com']);
  assert.deepEqual(calls.map((call) => call.fields['Role']), ['developer', 'tester', 'photographer']);
  const firstCall = calls[0];
  assert.ok(firstCall);
  assert.equal(typeof firstCall.fields.Password, 'string');
  assert.equal(calls.every((call) => call.options.typecast === true), true);
});

test('ensureSampleAuthUsers skips sample accounts that already exist', async () => {
  const originalCreate = authUserDependencies.createConfiguredRecord;
  const originalUpdate = authUserDependencies.updateConfiguredRecord;
  let callCount = 0;
  let updateCount = 0;

  authUserDependencies.createConfiguredRecord = async () => {
    callCount += 1;
    return {
      id: 'rec-unused',
      fields: {},
      createdTime: new Date().toISOString(),
    };
  };
  authUserDependencies.updateConfiguredRecord = async () => {
    updateCount += 1;
    return {
      id: 'rec-unused',
      fields: {},
      createdTime: new Date().toISOString(),
    };
  };

  try {
    await ensureSampleAuthUsers([
      { ...baseUser, email: 'developer@example.com', role: 'developer', passwordState: samplePasswordState('Developer123!'), mustChangePassword: false, allowedPages: sampleAllowedPages('developer') },
      { ...baseUser, email: 'tester@example.com', role: 'tester', passwordState: samplePasswordState('Tester123!'), mustChangePassword: false, allowedPages: sampleAllowedPages('tester') },
      { ...baseUser, email: 'photographer@example.com', role: 'photographer', passwordState: samplePasswordState('Photographer123!'), mustChangePassword: false, allowedPages: sampleAllowedPages('photographer') },
    ]);
  } finally {
    authUserDependencies.createConfiguredRecord = originalCreate;
    authUserDependencies.updateConfiguredRecord = originalUpdate;
  }

  assert.equal(callCount, 0);
  assert.equal(updateCount, 0);
});

test('ensureSampleAuthUsers resyncs sample accounts with stale passwords', async () => {
  const originalCreate = authUserDependencies.createConfiguredRecord;
  const originalUpdate = authUserDependencies.updateConfiguredRecord;
  const updateCalls: Array<{ source: string; recordId: string; fields: Record<string, unknown> }> = [];

  authUserDependencies.createConfiguredRecord = async () => {
    throw new Error('create should not be called');
  };
  authUserDependencies.updateConfiguredRecord = async (source, recordId, fields) => {
    updateCalls.push({ source, recordId, fields });
    return {
      id: recordId,
      fields,
      createdTime: new Date().toISOString(),
    };
  };

  try {
    await ensureSampleAuthUsers([
      {
        ...baseUser,
        airtableRecordId: 'rec-developer',
        email: 'developer@example.com',
        role: 'developer',
        passwordState: samplePasswordState('Developer123!'),
        mustChangePassword: false,
        allowedPages: sampleAllowedPages('developer'),
      },
      { ...baseUser, airtableRecordId: 'rec-tester', email: 'tester@example.com', role: 'tester', passwordState: hashedPasswordState, mustChangePassword: true, allowedPages: sampleAllowedPages('tester') },
      {
        ...baseUser,
        airtableRecordId: 'rec-photographer',
        email: 'photographer@example.com',
        role: 'photographer',
        passwordState: samplePasswordState('Photographer123!'),
        mustChangePassword: false,
        allowedPages: sampleAllowedPages('photographer'),
      },
    ]);
  } finally {
    authUserDependencies.createConfiguredRecord = originalCreate;
    authUserDependencies.updateConfiguredRecord = originalUpdate;
  }

  assert.equal(updateCalls.length, 1);
  assert.equal(updateCalls[0]?.source, 'users');
  assert.equal(updateCalls[0]?.recordId, 'rec-tester');
  assert.equal(updateCalls[0]?.fields['Email'], 'tester@example.com');
});
test('auth user lookups use the store seam so DATA_BACKEND_OVERRIDES can apply to users', async () => {
  const store = await import('../../../../../../aws/src/store/index.js');
  assert.equal(authUserDependencies.getConfiguredRecords, store.getConfiguredRecords);
  assert.equal(authUserDependencies.createConfiguredRecord, store.createConfiguredRecord);
  assert.equal(authUserDependencies.updateConfiguredRecord, store.updateConfiguredRecord);
});

test('users still stored with the retired processor role, or no role, get tester access', async () => {
  for (const storedRole of ['processor', '']) {
    clearAuthUserLookupCache();
    const original = authUserDependencies.getConfiguredRecords;
    authUserDependencies.getConfiguredRecords = async () => [{
      id: 'rec-legacy',
      createdTime: new Date().toISOString(),
      fields: {
        'User Id': 'u-legacy',
        Name: 'Legacy Processor',
        Email: 'legacy@example.com',
        Role: storedRole,
        Password: 'Legacy123!',
        MustChangePassword: false,
        'Allowed Pages': 'dashboard,inventory,listings,users',
      },
    }];

    try {
      const user = await findAuthUserByEmail('legacy@example.com');
      assert.equal(user?.role, 'tester', storedRole || '(blank)');
      assert.deepEqual(user?.allowedPages, ['dashboard', 'issues', 'workflow-guide', 'inventory']);
    } finally {
      authUserDependencies.getConfiguredRecords = original;
      clearAuthUserLookupCache();
    }
  }
});

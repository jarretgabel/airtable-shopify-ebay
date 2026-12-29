import { HttpError } from '../../shared/errors.js';
import { APP_PAGES, isAppPage, normalizeAllowedPages, type AppPage, type UserRole } from '../../shared/appPages.js';
import { createConfiguredRecord, getConfiguredRecords, updateConfiguredRecord } from '../../store/index.js';
import { parseStoredPasswordField, serializePasswordField, verifyStoredPassword, type StoredPasswordState } from './passwords.js';

const USER_FIELD_KEYS = {
  id: ['User Id', 'User ID', 'ID'],
  name: ['Name'],
  email: ['Email'],
  role: ['Role'],
  password: ['Password'],
  mustChangePassword: ['MustChangePassword', 'Must Change Password'],
  allowedPages: ['Allowed Pages', 'AllowedPages'],
} as const;
const ROLE_DEFAULTS_RECORD_PREFIX = '__role-defaults__:';

const SAMPLE_AUTH_USER_DEFINITIONS: Array<{
  id: string;
  name: string;
  email: string;
  role: Extract<UserRole, 'developer' | 'tester' | 'photographer'>;
  password: string;
}> = [
  { id: 'u-developer-sample', name: 'Devon Developer', email: 'developer@example.com', role: 'developer', password: 'Developer123!' },
  { id: 'u-tester-sample', name: 'Taylor Tester', email: 'tester@example.com', role: 'tester', password: 'Tester123!' },
  { id: 'u-photographer-sample', name: 'Phoebe Photographer', email: 'photographer@example.com', role: 'photographer', password: 'Photographer123!' },
];

export interface AuthUserRecord {
  id: string;
  sourceRecordId: string;
  name: string;
  email: string;
  role: UserRole;
  passwordState: StoredPasswordState;
  mustChangePassword: boolean;
  allowedPages: AppPage[];
}

export const authUserDependencies = {
  getConfiguredRecords,
  createConfiguredRecord,
  updateConfiguredRecord,
};

const AUTH_LOOKUP_FIELDS = [
  USER_FIELD_KEYS.id[0],
  USER_FIELD_KEYS.name[0],
  USER_FIELD_KEYS.email[0],
  USER_FIELD_KEYS.role[0],
  USER_FIELD_KEYS.password[0],
  USER_FIELD_KEYS.mustChangePassword[0],
  USER_FIELD_KEYS.allowedPages[0],
];

const AUTH_LOOKUP_CACHE_TTL_MS = 60 * 1000;

interface AuthLookupCacheEntry {
  expiresAt: number;
  user: AuthUserRecord | null;
}

const authLookupCache = new Map<string, AuthLookupCacheEntry>();

function getCachedAuthLookup(key: string): AuthUserRecord | null | undefined {
  const cached = authLookupCache.get(key);
  if (!cached) {
    return undefined;
  }

  if (cached.expiresAt <= Date.now()) {
    authLookupCache.delete(key);
    return undefined;
  }

  return cached.user;
}

function setCachedAuthLookup(key: string, user: AuthUserRecord | null): void {
  authLookupCache.set(key, {
    expiresAt: Date.now() + AUTH_LOOKUP_CACHE_TTL_MS,
    user,
  });
}

function cacheAuthUser(user: AuthUserRecord | null): void {
  if (!user) {
    return;
  }

  setCachedAuthLookup(getAuthLookupCacheKey('email', user.email), user);
  setCachedAuthLookup(getAuthLookupCacheKey('id', user.id), user);
}

export function clearAuthUserLookupCache(): void {
  authLookupCache.clear();
}

function normalizeFieldName(value: string): string {
  return value.trim().toLowerCase();
}

function getFieldValue(fields: Record<string, unknown>, candidates: readonly string[]): unknown {
  for (const candidate of candidates) {
    if (candidate in fields) {
      return fields[candidate];
    }

    const matched = Object.keys(fields).find((key) => normalizeFieldName(key) === normalizeFieldName(candidate));
    if (matched) {
      return fields[matched];
    }
  }

  return undefined;
}

function toSingleString(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    const firstString = value.find((entry): entry is string => typeof entry === 'string');
    return firstString?.trim() ?? '';
  }

  return '';
}

function parseBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'yes';
  }

  return false;
}

function parseRole(value: unknown): UserRole {
  const normalized = toSingleString(value).toLowerCase();
  if (normalized === 'admin') return 'admin';
  if (normalized === 'owner') return 'owner';
  if (normalized === 'developer') return 'developer';
  if (normalized === 'tester') return 'tester';
  if (normalized === 'photographer') return 'photographer';
  // The processor role was retired: anyone still stored as a processor, and any unknown or
  // blank role, gets tester access until an admin assigns a role in User Management.
  return 'tester';
}

function isRoleDefaultsRecordId(value: string): boolean {
  return value.trim().startsWith(ROLE_DEFAULTS_RECORD_PREFIX);
}

function parseAllowedPages(value: unknown, role: UserRole): AppPage[] {
  if (role === 'admin' || role === 'owner') {
    return normalizeAllowedPages([], role);
  }

  if (Array.isArray(value)) {
    return normalizeAllowedPages(
      value.filter((entry): entry is string => typeof entry === 'string').filter(isAppPage),
      role,
    );
  }

  const raw = toSingleString(value);
  if (!raw) {
    return [];
  }

  return normalizeAllowedPages(
    raw.split(',').map((entry) => entry.trim()).filter(isAppPage),
    role,
  );
}

function isMissingMustChangePasswordFieldError(error: unknown): boolean {
  return error instanceof HttpError
    && error.service === 'airtable'
    && error.code === 'AIRTABLE_HTTP_ERROR'
    && /Unknown field name:\s*"MustChangePassword"/i.test(error.message);
}

function getUnknownFieldName(error: unknown): string | undefined {
  if (!(error instanceof HttpError) || error.service !== 'airtable' || error.code !== 'AIRTABLE_HTTP_ERROR') {
    return undefined;
  }

  const match = error.message.match(/Unknown field name:\s*"([^"]+)"/i);
  return match?.[1];
}

async function getAuthLookupRecords(options: { filterByFormula?: string } = {}): Promise<Array<{ id: string; fields: Record<string, unknown> }>> {
  try {
    return await authUserDependencies.getConfiguredRecords('users', {
      ...options,
      fields: AUTH_LOOKUP_FIELDS,
    });
  } catch (error) {
    if (!getUnknownFieldName(error)) {
      throw error;
    }

    return authUserDependencies.getConfiguredRecords('users', options);
  }
}

function getAuthLookupCacheKey(kind: 'email' | 'id', value: string): string {
  return `${kind}:${value.trim().toLowerCase()}`;
}

function mapUserRecord(recordId: string, fields: Record<string, unknown>): AuthUserRecord | null {
  const id = toSingleString(getFieldValue(fields, USER_FIELD_KEYS.id)) || recordId;
  if (isRoleDefaultsRecordId(id)) {
    return null;
  }
  const email = toSingleString(getFieldValue(fields, USER_FIELD_KEYS.email)).toLowerCase();
  if (!email) {
    return null;
  }
  const name = toSingleString(getFieldValue(fields, USER_FIELD_KEYS.name)) || email || id;

  const role = parseRole(getFieldValue(fields, USER_FIELD_KEYS.role));
  const passwordState = parseStoredPasswordField(getFieldValue(fields, USER_FIELD_KEYS.password));
  const mustChangePassword = parseBoolean(getFieldValue(fields, USER_FIELD_KEYS.mustChangePassword)) || Boolean(passwordState.mustChangePassword);
  const allowedPages = parseAllowedPages(getFieldValue(fields, USER_FIELD_KEYS.allowedPages), role);

  return {
    id,
    sourceRecordId: recordId,
    name,
    email,
    role,
    passwordState,
    mustChangePassword,
    allowedPages,
  };
}

export async function loadAuthUsers(): Promise<AuthUserRecord[]> {
  const records = await authUserDependencies.getConfiguredRecords('users');
  return records
    .map((record) => mapUserRecord(record.id, record.fields))
    .filter((record): record is AuthUserRecord => Boolean(record));
}

export async function findAuthUserByEmail(email: string): Promise<AuthUserRecord | null> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) {
    return null;
  }

  const cacheKey = getAuthLookupCacheKey('email', normalizedEmail);
  const cached = getCachedAuthLookup(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const exactMatchRecords = await getAuthLookupRecords({
    filterByFormula: `{Email} = ${JSON.stringify(normalizedEmail)}`,
  });

  const exactMatch = exactMatchRecords
    .map((record) => mapUserRecord(record.id, record.fields))
    .find((record): record is AuthUserRecord => Boolean(record)) ?? null;

  if (exactMatch) {
    cacheAuthUser(exactMatch);
    return exactMatch;
  }

  const fallbackRecords = await getAuthLookupRecords({
    filterByFormula: `LOWER({Email}) = ${JSON.stringify(normalizedEmail)}`,
  });

  const fallbackMatch = fallbackRecords
    .map((record) => mapUserRecord(record.id, record.fields))
    .find((record): record is AuthUserRecord => Boolean(record)) ?? null;

  cacheAuthUser(fallbackMatch);
  return fallbackMatch;
}

export async function findAuthUserById(userId: string): Promise<AuthUserRecord | null> {
  const normalizedId = userId.trim();
  if (!normalizedId) {
    return null;
  }

  const cacheKey = getAuthLookupCacheKey('id', normalizedId);
  const cached = getCachedAuthLookup(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const records = await getAuthLookupRecords({
    filterByFormula: `{User Id} = ${JSON.stringify(normalizedId)}`,
  });

  const user = records
    .map((record) => mapUserRecord(record.id, record.fields))
    .find((record): record is AuthUserRecord => Boolean(record)) ?? null;

  cacheAuthUser(user);
  return user;
}

export async function updateAuthUserPassword(user: AuthUserRecord, password: string, mustChangePassword: boolean): Promise<void> {
  const passwordFieldValue = serializePasswordField(password, mustChangePassword);

  try {
    await authUserDependencies.updateConfiguredRecord('users', user.sourceRecordId, {
      [USER_FIELD_KEYS.password[0]]: passwordFieldValue,
      [USER_FIELD_KEYS.mustChangePassword[0]]: mustChangePassword,
    }, { typecast: true });
  } catch (error) {
    if (!isMissingMustChangePasswordFieldError(error)) {
      throw error;
    }

    await authUserDependencies.updateConfiguredRecord('users', user.sourceRecordId, {
      [USER_FIELD_KEYS.password[0]]: passwordFieldValue,
    }, { typecast: true });
  }

  authLookupCache.delete(getAuthLookupCacheKey('email', user.email));
  authLookupCache.delete(getAuthLookupCacheKey('id', user.id));
}

export async function updateAuthUserEmail(user: AuthUserRecord, nextEmail: string): Promise<void> {
  const normalizedEmail = nextEmail.trim().toLowerCase();
  if (!normalizedEmail) {
    throw new HttpError(400, 'Email is required', {
      service: 'auth',
      code: 'AUTH_EMAIL_REQUIRED',
      retryable: false,
    });
  }

  await authUserDependencies.updateConfiguredRecord('users', user.sourceRecordId, {
    [USER_FIELD_KEYS.email[0]]: normalizedEmail,
  }, { typecast: true });

  authLookupCache.delete(getAuthLookupCacheKey('email', user.email));
  authLookupCache.delete(getAuthLookupCacheKey('id', user.id));
}

async function createAuthUserRecord(fields: Record<string, unknown>): Promise<void> {
  const writableFields = { ...fields };

  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      await authUserDependencies.createConfiguredRecord('users', writableFields, { typecast: true });
      return;
    } catch (error) {
      const unknownField = getUnknownFieldName(error);
      if (!unknownField || !(unknownField in writableFields)) {
        throw error;
      }

      delete writableFields[unknownField];
    }
  }

  throw new Error('Failed to create auth user after removing unsupported fields.');
}

async function updateAuthUserConfiguredRecord(recordId: string, fields: Record<string, unknown>): Promise<void> {
  const writableFields = { ...fields };

  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      await authUserDependencies.updateConfiguredRecord('users', recordId, writableFields, { typecast: true });
      return;
    } catch (error) {
      const unknownField = getUnknownFieldName(error);
      if (!unknownField || !(unknownField in writableFields)) {
        throw error;
      }

      delete writableFields[unknownField];
    }
  }

  throw new Error('Failed to update auth user after removing unsupported fields.');
}

function buildSampleAllowedPages(role: Extract<UserRole, 'developer' | 'tester' | 'photographer'>): string {
  return normalizeAllowedPages([...APP_PAGES], role).join(',');
}

function buildSampleUserFields(definition: (typeof SAMPLE_AUTH_USER_DEFINITIONS)[number]): Record<string, unknown> {
  return {
    [USER_FIELD_KEYS.id[0]]: definition.id,
    [USER_FIELD_KEYS.name[0]]: definition.name,
    [USER_FIELD_KEYS.email[0]]: definition.email,
    [USER_FIELD_KEYS.role[0]]: definition.role,
    [USER_FIELD_KEYS.password[0]]: serializePasswordField(definition.password, false),
    [USER_FIELD_KEYS.mustChangePassword[0]]: false,
    [USER_FIELD_KEYS.allowedPages[0]]: buildSampleAllowedPages(definition.role),
  };
}

export async function ensureSampleAuthUsers(users: AuthUserRecord[]): Promise<void> {
  const existingUsersByEmail = new Map(users.map((user) => [user.email, user]));

  for (const definition of SAMPLE_AUTH_USER_DEFINITIONS) {
    const existingUser = existingUsersByEmail.get(definition.email);
    const sampleFields = buildSampleUserFields(definition);

    if (!existingUser) {
      await createAuthUserRecord(sampleFields);
      continue;
    }

    const expectedAllowedPages = buildSampleAllowedPages(definition.role);
    const currentAllowedPages = normalizeAllowedPages(existingUser.allowedPages, existingUser.role).join(',');
    const passwordMatches = verifyStoredPassword(definition.password, existingUser.passwordState);
    const needsSync = existingUser.role !== definition.role
      || existingUser.mustChangePassword
      || currentAllowedPages !== expectedAllowedPages
      || !passwordMatches;

    if (needsSync) {
      await updateAuthUserConfiguredRecord(existingUser.sourceRecordId, sampleFields);
    }
  }
}
import { parseStoredPasswordField } from '../../providers/auth/passwords.js';

interface FieldRecord {
  fields: Record<string, unknown>;
}

// User records never leave the server with their password hash. MustChangePassword is kept,
// filled from the stored password payload when the column itself is empty.
export function redactUserRecord<T extends FieldRecord>(source: string, record: T): T {
  if (source !== 'users' || !('Password' in record.fields)) {
    return record;
  }

  const { Password: storedPassword, ...fields } = record.fields;
  const mustChangePassword = fields.MustChangePassword === true
    || Boolean(parseStoredPasswordField(storedPassword).mustChangePassword);
  return { ...record, fields: { ...fields, MustChangePassword: mustChangePassword } };
}

export function redactUserRecords<T extends FieldRecord>(source: string, records: T[]): T[] {
  return source === 'users' ? records.map((record) => redactUserRecord(source, record)) : records;
}

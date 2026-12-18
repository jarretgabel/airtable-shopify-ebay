import test from 'node:test';
import assert from 'node:assert/strict';
import { redactUserRecord, redactUserRecords } from '../../../../../../aws/src/handlers/airtable/redactUserRecords.js';
import { serializePasswordField } from '../../../../../../aws/src/providers/auth/passwords.js';

test('redactUserRecords drops the password hash from user records and keeps MustChangePassword', () => {
  const [record] = redactUserRecords('users', [{
    id: 'rec-1',
    fields: { Email: 'a@example.com', Password: serializePasswordField('Secret123!', true) },
  }]);

  assert.equal('Password' in record.fields, false);
  assert.equal(record.fields.MustChangePassword, true);
  assert.equal(record.fields.Email, 'a@example.com');
});

test('redactUserRecord leaves other sources untouched', () => {
  const record = { id: 'rec-2', fields: { Password: 'not-a-user-field' } };
  assert.equal(redactUserRecord('inventory-directory', record), record);
});

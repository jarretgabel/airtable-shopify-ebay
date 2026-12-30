import assert from 'node:assert/strict';
import test from 'node:test';
import { parseContactProfile, parseInquiryId, parseOnMailingList } from '../../../../../../aws/src/handlers/crm/contactInput.js';

const person = { firstName: ' Pat ', lastName: 'Lee', email: 'Pat@X.com', types: ['vendor', 'seller', 'seller'] };

test('a profile is trimmed, with types in order and no repeats', () => {
  assert.deepEqual(parseContactProfile(person), {
    firstName: 'Pat', lastName: 'Lee', company: null, email: 'pat@x.com', mobilePhone: null, officePhone: null, types: ['seller', 'vendor'],
  });
});

test('a profile needs a name or company, a way to reach them, and a type', () => {
  assert.throws(() => parseContactProfile({ ...person, firstName: '', lastName: null }), /name or a company/);
  assert.throws(() => parseContactProfile({ ...person, email: null }), /email or a phone/);
  assert.throws(() => parseContactProfile({ ...person, types: [] }), /at least one type/);
  assert.throws(() => parseContactProfile({ ...person, types: ['seller', 'admin'] }), /at least one type/);
  assert.throws(() => parseContactProfile({ ...person, email: 'nope' }), /email is not valid/);
  assert.throws(() => parseContactProfile({ ...person, mobilePhone: '555' }), /mobilePhone is not a full phone number/);
});

test('the question id is optional but has to be an id', () => {
  assert.equal(parseInquiryId({}), null);
  assert.throws(() => parseInquiryId({ inquiryId: 'q1' }), /inquiryId is not valid/);
});

test('the mailing list switch has to be on or off', () => {
  assert.equal(parseOnMailingList({ onList: false }), false);
  assert.throws(() => parseOnMailingList({}), /onList must be true or false/);
  assert.throws(() => parseOnMailingList({ onList: 'false' }), /onList must be true or false/);
});

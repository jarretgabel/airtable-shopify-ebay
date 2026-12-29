import assert from 'node:assert/strict';
import test from 'node:test';
import { parseContent, parseContentChanges, parseFact, parseFactChanges, parseId } from '../../../../../../aws/src/handlers/marketing/contentInput.js';

test('an article needs a title and a site, and starts as an idea', () => {
  assert.deepEqual(parseContent({ title: ' Sell a turntable? ', site: 'both' }), {
    title: 'Sell a turntable?', site: 'both', stage: 'idea', questionIds: [], factIds: [], owner: null, dueOn: null, draftUrl: null, publishedUrl: null, notes: null,
  });
  assert.throws(() => parseContent({ title: ' ', site: 'both' }), /title is required/);
  assert.throws(() => parseContent({ title: 'A', site: 'ebay' }), /site/);
  assert.throws(() => parseContent({ title: 'A', site: 'both', stage: 'live' }), /stage/);
});

test('ids are kept once, and question ids in capitals', () => {
  assert.deepEqual(parseContentChanges({ questionIds: ['s8', 'S8 ', 'G2'], factIds: ['pickup', 'pickup'] }), { questionIds: ['S8', 'G2'], factIds: ['pickup'] });
  assert.throws(() => parseContentChanges({ questionIds: ['what?'] }), /questionIds/);
  assert.throws(() => parseContentChanges({ factIds: 'pickup' }), /list/);
});

test('a due date must exist and a link must be https', () => {
  assert.deepEqual(parseContentChanges({ dueOn: '2027-01-31', publishedUrl: 'https://x.com/a' }), { dueOn: '2027-01-31', publishedUrl: 'https://x.com/a' });
  for (const dueOn of ['2026-02-30', '1/2/2027', 'soon']) assert.throws(() => parseContentChanges({ dueOn }), /dueOn/);
  for (const draftUrl of ['javascript:alert(1)', 'http://x.com', 'https://']) assert.throws(() => parseContentChanges({ draftUrl }), /https/);
});

test('changes hold only the fields sent, and an empty one clears the field', () => {
  assert.deepEqual(parseContentChanges({ stage: 'review' }), { stage: 'review' });
  assert.deepEqual(parseContentChanges({ owner: '', dueOn: null }), { owner: null, dueOn: null });
  assert.throws(() => parseContentChanges({ id: 'a1' }), /Nothing to save/);
});

test('a new fact cannot arrive already confirmed', () => {
  assert.deepEqual(parseFact({ topic: 'Selling', question: 'Cash?', status: 'confirmed', confirmedBy: 'Adam' }), { topic: 'Selling', question: 'Cash?', answer: null });
  assert.deepEqual(parseFactChanges({ status: 'confirmed', confirmedBy: 'Adam' }), { status: 'confirmed' });
  assert.throws(() => parseFactChanges({ status: 'maybe' }), /status/);
  assert.equal(parseId('listening-room', 'factId'), 'listening-room');
  assert.throws(() => parseId('A B', 'factId'), /factId/);
});

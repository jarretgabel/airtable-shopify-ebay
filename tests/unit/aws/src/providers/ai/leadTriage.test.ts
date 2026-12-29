import assert from 'node:assert/strict';
import test from 'node:test';
import { describeLead, parseTriageAnswer, removePersonalDetails, triageLead, type TriageLead } from '../../../../../../aws/src/providers/ai/leadTriage.js';

const item = { make: 'Mark Levinson', model: 'No. 27', condition: '8/10: Very Good', issues: null, included: null, originalBox: 'Yes', originalOwner: null, smoke: null };
const lead = (over: Partial<TriageLead> = {}): TriageLead => ({ region: 'Greater NYC', items: [item], sellerDetails: ['Mark Example', 'mark@example.com', '(555) 010-2000', '10001'], ...over });

test('only gear and the drop-off choice are sent, never who the seller is', () => {
  const sent = describeLead(lead({ items: [{ ...item, included: 'Call Mark at 555-010-2000 or mark.example@mail.example.com, 12 Example Street, 10001. Pics https://example.com/x Thanks, Dana' }] }));
  assert.match(sent, /Item 1: Mark Levinson \/ No\. 27/);
  assert.match(sent, /Drop-off choice: Greater NYC/);
  for (const secret of [/555/, /@/, /https/, /10001/, /Example Street/, /Dana/, /Call Mark/]) assert.doesNotMatch(sent, secret);
});

test('an unexpected region is not passed on, and model numbers survive', () => {
  assert.match(describeLead(lead({ region: '12 Example Street' })), /Drop-off choice: not given/);
  assert.equal(removePersonalDetails('MC275, CDP-X779ES, 802 D3, 120V, serial 1234567'), 'MC275, CDP-X779ES, 802 D3, 120V, serial 1234567');
});

test('an answer that breaks the rules is refused', () => {
  assert.deepEqual(parseTriageAnswer('{"keep_score":12,"reason":"mass-market","explanation":" A common receiver. "}'), { keepScore: 12, reason: 'mass-market', explanation: 'A common receiver.' });
  for (const bad of ['nope', 'null', '{"keep_score":120,"reason":"unsure","explanation":"x"}', '{"keep_score":5,"reason":"junk","explanation":"x"}', '{"keep_score":5,"reason":"unsure","explanation":""}']) {
    assert.throws(() => parseTriageAnswer(bad), /no usable answer/);
  }
});

test('a refusal or a cut-off reply is not read as a verdict', async (t) => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  const reply = (stop: string) => new Response(JSON.stringify({ stop_reason: stop, content: [{ type: 'text', text: '{"keep_score":1,"reason":"not-a-lead","explanation":"x"}' }], usage: { input_tokens: 5, output_tokens: 2 } }));
  let stop = 'refusal';
  t.mock.method(globalThis, 'fetch', async () => reply(stop));
  await assert.rejects(triageLead(lead()), { code: 'AI_INVALID_RESPONSE' });
  stop = 'end_turn';
  assert.equal((await triageLead(lead())).keepScore, 1);
});

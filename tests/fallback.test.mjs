// A question never dead-ends: every failure path has something true to say back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fallbackAnswer } from '../server/fallback.js';

test('a reference answer is offered before apologies', () => {
  const reply = fallbackAnswer({ reason: 'capacity', reference: { answer: 'The capital of Kenya is **Nairobi**.', label: 'Countries List' } });
  assert.match(reply.answer, /^The model is busy/);
  assert.match(reply.answer, /The capital of Kenya is Nairobi\./);
  assert.equal(reply.answer.includes('**'), false, 'markdown is stripped: this is plain speech');
  assert.equal(reply.label, 'Reference: Countries List');
});

test('each reason says what actually happened', () => {
  const reasons = {
    capacity: /busy with another answer/,
    storage: /no space left/,
    runtime: /cannot run the model binary/,
    timeout: /took too long/,
    early: /stopped early/,
    unknown: /could not be reached/,
  };
  for (const [reason, pattern] of Object.entries(reasons)) {
    assert.match(fallbackAnswer({ reason }).answer, pattern, reason);
  }
});

test('a live question points at the switch that would answer it', () => {
  assert.match(fallbackAnswer({ question: 'what is the latest news about Kenya' }).answer, /turn on \*\*Search\*\*/);
  // An open question names the shapes that do work, instead of "ask me again" — which the
  // person has no way to interpret.
  const open = fallbackAnswer({ question: 'write me a poem' }).answer;
  assert.match(open, /Ask me a fact, a sum/);
  assert.doesNotMatch(open, /Search/);
});

test('a build with no model does not promise a retry it cannot keep', () => {
  const offline = fallbackAnswer({ reason: 'offline', question: 'write me a poem' }).answer;
  assert.match(offline, /no language model attached/);
  assert.match(offline, /connect a model/);
  assert.doesNotMatch(offline, /Try again in a moment/);
  // A reference answer still comes first: it is exact whatever the reason was.
  assert.match(fallbackAnswer({ reason: 'offline', reference: { answer: 'Nairobi.', label: 'Countries List' } }).answer, /Nairobi\./);
});

test('it always ends with a next step', () => {
  for (const reason of ['capacity', 'storage', 'runtime', 'timeout', 'model']) {
    for (const question of ['', 'what is the capital of kenya', 'latest news']) {
      assert.match(fallbackAnswer({ reason, question }).answer, /(?:Search|Ask me a fact).*Try again in a moment\.$/s);
    }
  }
});

test('a failure after the stream started still finishes with an answer', async () => {
  const { failurePiece, reasonFor } = await import('../server/fallback.js');
  // The exact errors prepare() throws, in the order the handler classifies them.
  assert.equal(reasonFor(new Error('Limited model memory')), 'capacity');
  assert.equal(reasonFor(new Error('Insufficient model storage space')), 'storage');
  assert.equal(reasonFor(Object.assign(new Error('Cannot find module'), { code: 'MODULE_NOT_FOUND' })), 'runtime');
  assert.equal(reasonFor(Object.assign(new Error('timed out'), { name: 'TimeoutError' })), 'timeout');
  assert.equal(reasonFor(new Error('Generation ended early')), 'early');
  assert.equal(reasonFor(undefined), 'model');

  const withReference = failurePiece(new Error('Generation ended early'), {
    reference: { answer: 'Kenya is in **Africa**.', label: 'Countries List' },
    question: 'where is kenya',
  });
  assert.match(withReference.piece, /Kenya is in Africa\./);
  assert.equal(withReference.fallback, 'Reference: Countries List');

  const without = failurePiece(new Error('Limited model memory'), { question: 'what is the latest news' });
  assert.match(without.piece, /busy with another answer/);
  assert.match(without.piece, /\*\*Search\*\*/);
  assert.equal(without.fallback, 'Sky');
});

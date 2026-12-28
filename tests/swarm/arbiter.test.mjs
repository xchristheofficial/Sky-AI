// Answer, ask, or stay silent — with the thresholds written down, not tuned into an answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arbitrate } from '../../server/swarm/arbiter.js';

const group = (claim, weight, answer = claim) => ({ claim, weight, answer, members: ['m'] });

test('a clear winner is the answer', () => {
  const decision = arbitrate([group('nairobi', 3), group('mombasa', 1)]);
  assert.equal(decision.kind, 'answer');
  assert.equal(decision.answer, 'nairobi');
});

test('a split decision is a question', () => {
  const decision = arbitrate([group('a', 2), group('b', 2)]);
  assert.equal(decision.kind, 'ask');
  assert.equal(decision.options.length, 2);
});

test('a thin plurality is silence, not a guess', () => {
  const decision = arbitrate([group('a', 1), group('b', 1), group('c', 1)]);
  assert.equal(decision.kind, 'silent');
});

test('no proposals at all is silence', () => {
  assert.deepEqual(arbitrate([]), { kind: 'silent', reason: 'no member answered' });
});

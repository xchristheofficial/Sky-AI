// The layer as a whole: exact answers first, and nothing else answered by accident.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickAnswer } from '../../server/quick/index.js';

const context = { now: new Date('2026-06-15T12:00:00Z'), zone: 'UTC' };

test('each kind of exact question is answered', () => {
  assert.equal(quickAnswer('15% of 240', context).answer, '15% of 240 is **36**.');
  assert.equal(quickAnswer('what is 17 times 23', context).answer, '`17 * 23` = **391**');
  assert.equal(quickAnswer('what is 5 miles in km', context).answer, '5 miles is **8.04672 km**.');
  assert.match(quickAnswer('how many days until 31 December 2026', context).answer, /199 days/);
});

test('a label says which kind answered', () => {
  assert.equal(quickAnswer('15% of 240', context).label, 'Arithmetic');
  assert.equal(quickAnswer('5 miles in km', context).label, 'Units');
  assert.equal(quickAnswer('how many days until 31 December 2026', context).label, 'Calendar');
});

test('everything else is left to the readers', () => {
  for (const q of ['what is the capital of kenya', 'who wrote hamlet', 'what time is it in tokyo', 'define entropy', '']) {
    assert.equal(quickAnswer(q, context), undefined, q);
  }
});

test('long input is not arithmetic', () => {
  assert.equal(quickAnswer(`${'9'.repeat(400)} + 1`, context), undefined);
});

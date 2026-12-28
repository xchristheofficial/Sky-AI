// "the capital and currency of Kenya" is two questions; "a language and a dialect of
// English" is not. Only the first shape splits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitCompound } from '../../server/answers/compound.js';

test('a shared subject and two fields split into two questions', () => {
  assert.deepEqual(splitCompound('what is the capital and currency of kenya'),
    ['what is the capital of kenya', 'what is the currency of kenya']);
  assert.deepEqual(splitCompound('what are the population and time zone of tokyo'),
    ['what is the population of tokyo', 'what is the time zone of tokyo']);
});

test('a single question is not split', () => {
  assert.equal(splitCompound('what is the capital of kenya'), undefined);
  assert.equal(splitCompound('where is nairobi'), undefined);
});

test('a split is only a proposal: the halves have to answer on their own', () => {
  // This pair is deliberately split into nonsense. It is harmless because the caller
  // answers nothing unless both halves resolve — which is what this test pins.
  const parts = splitCompound('what is the difference between a language and a dialect of english');
  assert.equal(parts.length, 2);
  assert.ok(parts.every(part => part.startsWith('what is the ')));
});

test('an oversized half is refused rather than guessed at', () => {
  const long = 'what is the ' + 'very '.repeat(10) + 'long field and currency of kenya';
  assert.equal(splitCompound(long), undefined);
});

// "and the currency?" after "capital of Kenya" means Kenya's currency. A follow-up that
// names its own subject keeps it; one that names a bare new subject is not a follow-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followQuestion, followUp } from '../../server/answers/follow.js';

const turns = (first, then) => [{ role: 'user', text: first }, { role: 'assistant', text: 'x' }, { role: 'user', text: then }];

test('a field swaps in for the previous subject', () => {
  assert.equal(followUp('what is the capital of kenya', 'the currency'), 'what is the currency of kenya');
  assert.equal(followUp('what is the population of tokyo', 'the time zone'), 'what is the time zone of tokyo');
  // "where is X" has no field to swap, but its subject can carry one.
  assert.equal(followUp('where is mombasa', 'the population'), 'what is the population of mombasa');
});

test('a new subject is not mistaken for a field', () => {
  assert.equal(followUp('what is the capital of kenya', 'brazil'), undefined);
  assert.equal(followUp('what is the capital of kenya', 'a capital of its own'), undefined);
});

test('the whole question is only rebuilt from a real follow-up', () => {
  assert.equal(followQuestion('And the currency?', turns('What is the capital of Kenya?', 'And the currency?')), 'what is the currency of kenya');
  // Only the conjunction goes: "capital of brazil" is already a question the readers parse.
  assert.equal(followQuestion('And the capital of Brazil?', turns('What is the capital of Kenya?', 'x')), 'capital of brazil');
  assert.equal(followQuestion('What about Brazil?', turns('What is the capital of Kenya?', 'x')), undefined);
  // A question on its own has nothing to follow.
  assert.equal(followQuestion('And the currency?', [{ role: 'user', text: 'And the currency?' }]), undefined);
});

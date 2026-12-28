// Counts come from the pack, not from a guess at the number of rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { counts } from '../../../server/answers/ranking/counts.js';
import { lookup } from './fixture.mjs';

test('the number of countries and continents', () => {
  assert.equal(counts('how many countries are there', lookup).answer, 'The pack holds **247** countries, across **7** continents.');
});

test('how many are landlocked, and how many are in a continent', () => {
  assert.equal(counts('how many countries are landlocked', lookup).answer, '**45** countries are landlocked.');
  assert.equal(counts('how many countries are in africa', lookup).answer, '**60** countries are in Africa.');
});

test('a count the pack does not hold is silence, not zero', () => {
  assert.equal(counts('how many countries are in narnia', lookup), undefined);
  // A lookup that knows nothing answers nothing: no row, no count, no zero.
  assert.equal(counts('how many countries are in the un', () => undefined), undefined);
});

test('an unrelated question is not a count', () => {
  assert.equal(counts('how many people live in nairobi', lookup), undefined);
});

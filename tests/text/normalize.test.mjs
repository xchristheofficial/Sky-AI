// The build folds every term with this function; the runtime folds every question with it.
// If the two disagree, nothing is ever found, so the behaviour is pinned here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../../server/text/normalize.js';

test('case, accents and punctuation fold away', () => {
  assert.equal(normalize('Brasília'), 'brasilia');
  assert.equal(normalize('  Kenya!! '), 'kenya');
  assert.equal(normalize("Côte d'Ivoire"), 'cote d ivoire');
});

test('digits and letters survive, runs of anything else become one space', () => {
  assert.equal(normalize('ISO-4217 / 3'), 'iso 4217 3');
  assert.equal(normalize('a\u0000b'), 'a b');
});

test('already folded text is unchanged', () => {
  for (const text of ['gold', 'north america', 'ismail al jazari', '42']) assert.equal(normalize(text), text);
});

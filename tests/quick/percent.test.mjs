// Percentages: the arithmetic with the sentence around it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { percent } from '../../server/quick/percent.js';

test('a percentage of a number', () => {
  assert.equal(percent('15% of 240'), '15% of 240 is **36**.');
  assert.equal(percent('what is 15% of 1,240'), '15% of 1,240 is **186**.');
});

test('a discount is the amount left, and the saving', () => {
  assert.equal(percent('20% off 80'), '20% off 80 is **64** (a saving of 16).');
});

test('what percent one number is of another', () => {
  assert.equal(percent('what percent is 30 of 120'), '30 is **25%** of 120.');
  assert.equal(percent('what percent is 1 of 0'), undefined);
});

test('a change from one number to another', () => {
  assert.equal(percent('increase from 40 to 50'), 'Going from 40 to 50 is a **25% increase** (10).');
  assert.equal(percent('change from 50 to 40'), 'Going from 50 to 40 is a **20% decrease** (10).');
  assert.match(percent('increase from 0 to 5'), /undefined/);
  assert.match(percent('change from 5 to 5'), /no change/);
});

test('plain arithmetic is not a percentage question', () => {
  assert.equal(percent('2 + 3'), undefined);
});

// The three ways a number is written, and the one way it is read back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Num, commas, parse, show } from '../../server/quick/number.js';

test('a number is shown exactly when it is exact', () => {
  assert.equal(show(new Num('36')), '36');
  assert.equal(show(new Num(1).div(3)), '0.3333333333333333');
});

test('thousands are separated and fractions are not', () => {
  assert.equal(commas('1234567'), '1,234,567');
  assert.equal(commas('1234.5678'), '1,234.5678');
  assert.equal(commas('999'), '999');
});

test('a typed number is read the way it was typed', () => {
  assert.equal(parse('1,234').toString(), '1234');
  assert.equal(parse(' 12.5 ').toString(), '12.5');
  assert.equal(parse('−7').toString(), '-7');
  assert.equal(parse('twelve'), undefined);
  assert.equal(parse('1.2.3'), undefined);
});

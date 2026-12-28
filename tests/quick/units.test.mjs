// Conversion through the same library the browser uses, so the two never disagree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conversion } from '../../server/quick/units.js';

test('exact conversions say "is"', () => {
  assert.equal(conversion('5 miles in km'), '5 miles is **8.04672 km**.');
  assert.equal(conversion('100 c to f'), '100 C is **212 F**.');
  assert.equal(conversion('3 hours in minutes'), '3 hours is **180 minutes**.');
});

test('inexact ones say "about", to six significant digits', () => {
  assert.equal(conversion('12 kg in lb'), '12 kg is about **26.4555 lb**.');
});

test('the inverse shape and a bare amount', () => {
  assert.equal(conversion('how many grams in a pound'), '1 pound is **453.59237 grams**.');
});

test('incomparable units and unknown ones stay silent', () => {
  assert.equal(conversion('5 km in kg'), undefined);
  assert.equal(conversion('5 wibbles in wobbles'), undefined);
  assert.equal(conversion('what is the capital of kenya'), undefined);
});

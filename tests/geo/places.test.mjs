// One place from a name, or nothing when the ambiguity is real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeLabel, unambiguous } from '../../server/geo/places.js';

const austin = { name: 'Austin', region: 'Texas', country: 'United States', population: 1028225 };
const small = { name: 'Austin', region: 'Minnesota', country: 'United States', population: 25138 };

test('a dominant name answers', () => {
  assert.equal(unambiguous([austin, small]), austin);
  assert.equal(unambiguous([austin]), austin);
  assert.equal(unambiguous(austin), austin);
});

test('comparable names and no result are silence', () => {
  assert.equal(unambiguous([austin, { ...small, population: 900000 }]), undefined);
  assert.equal(unambiguous(undefined), undefined);
  assert.equal(unambiguous([]), undefined);
});

test('a label reads as a place', () => {
  assert.equal(placeLabel(austin), 'Austin, Texas, United States');
  assert.equal(placeLabel({ name: 'Mombasa', country: 'Kenya' }), 'Mombasa, Kenya');
});

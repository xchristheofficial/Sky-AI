// Two rows, one comparison, both numbers shown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare } from '../../../server/answers/ranking/compare.js';
import { lookup } from './fixture.mjs';

test('compares two countries by area', () => {
  assert.equal(compare('is kenya bigger than uganda', lookup).answer, 'Kenya is **bigger** than Uganda: 580,367 km² against 241,550 km².');
  assert.equal(compare('is uganda bigger than kenya', lookup).answer, 'Kenya is **bigger** than Uganda: 580,367 km² against 241,550 km².');
});

test('compares two cities by population', () => {
  assert.equal(compare('which is bigger, nairobi or mombasa', lookup).answer, 'Nairobi is **bigger** than Mombasa: 2,750,547 people against 799,668.');
});

test('an unknown side stays silent rather than half-answering', () => {
  assert.equal(compare('is kenya bigger than narnia', lookup), undefined);
  assert.equal(compare('is atlantis bigger than kenya', lookup), undefined);
  assert.equal(compare('what is the area of kenya', lookup), undefined);
});

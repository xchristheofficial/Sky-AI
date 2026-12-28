// "How big is Kenya?" is the land area, formatted for a person.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaOf } from '../../../server/answers/profile/area.js';
import { lookup } from './countries.mjs';

test('answers the area with a thousands separator', () => {
  assert.equal(areaOf('what is the area of kenya', lookup).answer, 'Kenya covers **580,367 km²**.');
  assert.equal(areaOf('how big is japan', lookup).answer, 'Japan covers **377,930 km²**.');
});

test('accepts the ways people ask, and nothing else', () => {
  for (const q of ['area of kenya', 'what is the size of kenya', 'how large is kenya', 'what is the land area of kenya']) {
    assert.match(areaOf(q, lookup).answer, /580,367/, q);
  }
  assert.equal(areaOf('what is the area of narnia', lookup), undefined);
  assert.equal(areaOf('how big is the moon', lookup), undefined);
});

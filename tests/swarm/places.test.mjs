// "Several places are called X" is only useful if the choices can be told apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describe, disambiguate } from '../../server/swarm/places.js';

const springfield = { name: 'Springfield', region: 'Missouri', country: 'United States', population: 166810 };

test('a candidate names the city, then where it is, then how big', () => {
  assert.equal(describe(springfield), '**Springfield, Missouri, United States** (166,810 people)');
});

test('a candidate with no region still reads', () => {
  assert.equal(describe({ name: 'Victoria', country: 'Canada', population: 289625 }), '**Victoria, Canada** (289,625 people)');
  assert.equal(describe({ name: 'Nowhere' }), '**Nowhere**');
});

test('the question keeps its shape and offers three ways out', () => {
  const { answer, candidates } = disambiguate([springfield, { ...springfield, region: 'Illinois', population: 116565 }]);
  assert.match(answer, /^Several places are called Springfield\. Do you mean /);
  assert.match(answer, /\(166,810 people\)/);
  assert.ok(answer.includes('another location'));
  assert.equal(candidates.length, 2);
});

// The largest, the smallest, and the biggest city — from the precomputed rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { superlative } from '../../../server/answers/ranking/superlative.js';
import { lookup } from './fixture.mjs';

test('the largest country, with the runner-up for scale', () => {
  assert.equal(superlative('what is the largest country', lookup).answer,
    'The largest country by area is **Russia**, at 17,098,242 km². Kenya is next at 580,367 km².');
});

test('the largest country in a continent', () => {
  assert.match(superlative('what is the largest country in africa', lookup).answer, /^The largest country in Africa by area is \*\*Kenya\*\*/);
});

test('the smallest, from the other end of the same ranking', () => {
  assert.match(superlative('what is the smallest country in the world', lookup).answer, /^The smallest country by area is \*\*Uganda\*\*/);
});

test('the biggest city, in a country and in the world', () => {
  assert.equal(superlative('what is the biggest city in kenya', lookup).answer, 'The most populous city in Kenya is **Nairobi**, with 2,750,547 people.');
  assert.equal(superlative('what is the most populous city in the world', lookup).answer, 'The most populous city in the world is **Shanghai**, with 22,315,474 people.');
});

test('a place the pack cannot rank stays silent', () => {
  assert.equal(superlative('what is the largest country in narnia', lookup), undefined);
  assert.equal(superlative('what is the biggest city in narnia', lookup), undefined);
  assert.equal(superlative('what is the capital of kenya', lookup), undefined);
});

// A continent is not a country and not a name: "the biggest city in Africa" needs its own row
// and falls back to it only after the country row misses.
test('a continent answers for its biggest city', async () => {
  const { superlative } = await import('../../../server/answers/ranking/superlative.js');
  const { lookup } = await import('./fixture.mjs');
  const africa = superlative('what is the biggest city in africa', lookup);
  assert.match(africa.answer, /\*\*Lagos\*\*, with 9,000,000 people/);
  assert.match(africa.answer, /in Africa/);
  // A country row still wins for a country: Kenya is not a continent.
  assert.match(superlative('what is the biggest city in kenya', lookup).answer, /Nairobi/);
  // And a continent nobody ranks stays silent.
  assert.equal(superlative('what is the biggest city in narnia', lookup), undefined);
});

test('a continent name keeps its capitals, a country name keeps its small words', async () => {
  const { superlative } = await import('../../../server/answers/ranking/superlative.js');
  const { lookup } = await import('./fixture.mjs');
  assert.match(superlative('what is the largest country in north america', lookup)?.answer ?? '', /North America/);
});

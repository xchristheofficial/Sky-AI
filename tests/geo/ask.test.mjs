// The two place questions, including the unit that was asked for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDistance, parsePopulation } from '../../server/geo/ask.js';

test('distance is parsed from the shapes people type', () => {
  assert.deepEqual(parseDistance('How far is Nairobi from Mombasa?'), { from: 'nairobi', to: 'mombasa', unit: 'km' });
  assert.deepEqual(parseDistance('How far is Nairobi from Mombasa in miles?'), { from: 'nairobi', to: 'mombasa', unit: 'mi' });
  assert.deepEqual(parseDistance('distance between Tokyo and Osaka'), { from: 'tokyo', to: 'osaka', unit: 'km' });
  assert.deepEqual(parseDistance('how many km between Paris and London'), { from: 'paris', to: 'london', unit: 'km' });
});

test('population is parsed from the shapes people type', () => {
  assert.equal(parsePopulation('What is the population of Lima?'), 'lima');
  assert.equal(parsePopulation('How many people live in Lagos?'), 'lagos');
  assert.equal(parsePopulation('how big is Tokyo'), 'tokyo');
  assert.equal(parsePopulation('what is the capital of Kenya'), undefined);
  assert.equal(parsePopulation('population of ' + 'x'.repeat(80)), undefined, 'absurdly long is refused');
});

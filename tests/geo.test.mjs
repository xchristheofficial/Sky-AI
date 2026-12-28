// Distance and population answers: the arithmetic is ours, the coordinates and
// populations are GeoNames. Every case where the answer would be a guess must be
// silent, because a wrong distance is worse than no distance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geoFor, haversine, parseDistance, parsePopulation } from '../server/geo.js';

const nairobi = { name: 'Nairobi', country: 'Kenya', lat: -1.2921, lon: 36.8219, population: 4397073 };
const mombasa = { name: 'Mombasa', country: 'Kenya', lat: -4.0435, lon: 39.6682, population: 1208333 };
const tokyo = { name: 'Tokyo', country: 'Japan', lat: 35.6895, lon: 139.6917, population: 8336599 };
const osaka = { name: 'Osaka', country: 'Japan', lat: 34.6937, lon: 135.5023, population: 2592413 };
const places = {
  nairobi: [nairobi], mombasa: [mombasa], tokyo: [tokyo], osaka: [osaka],
  paris: [{ name: 'Paris', country: 'France', lat: 48.8534, lon: 2.3488, population: 2138551 }],
  london: [{ name: 'London', country: 'United Kingdom', lat: 51.5085, lon: -0.1257, population: 7556900 }],
  // A name shared by two comparable cities: never answer on the reader's behalf.
  springfield: [
    { name: 'Springfield', region: 'Missouri', country: 'United States', lat: 37.2153, lon: -93.2982, population: 169724 },
    { name: 'Springfield', region: 'Massachusetts', country: 'United States', lat: 42.1015, lon: -72.5898, population: 155929 },
  ],
  // …and one where the bigger city clearly wins.
  portland: [
    { name: 'Portland', region: 'Oregon', country: 'United States', lat: 45.5234, lon: -122.6762, population: 652503 },
    { name: 'Portland', region: 'Maine', country: 'United States', lat: 43.6615, lon: -70.2553, population: 66881 },
  ],
};
const find = name => places[name];

test('great-circle distance matches known city pairs', () => {
  assert.ok(Math.abs(haversine(nairobi, mombasa) - 441) < 3, 'Nairobi to Mombasa is ~441 km');
  assert.ok(Math.abs(haversine(tokyo, osaka) - 397) < 5, 'Tokyo to Osaka is ~397 km');
  assert.equal(haversine(nairobi, nairobi), 0);
});

test('parses the ways people ask for a distance', () => {
  assert.deepEqual(parseDistance('How far is Nairobi from Mombasa?'), { from: 'nairobi', to: 'mombasa', unit: 'km' });
  assert.deepEqual(parseDistance('how far is it from Tokyo to Osaka'), { from: 'tokyo', to: 'osaka', unit: 'km' });
  assert.deepEqual(parseDistance('distance between Tokyo and Osaka'), { from: 'tokyo', to: 'osaka', unit: 'km' });
  assert.deepEqual(parseDistance('What is the distance from Paris to London in miles?'), { from: 'paris', to: 'london', unit: 'mi' });
  assert.deepEqual(parseDistance('how many km is it from Nairobi to Mombasa'), { from: 'nairobi', to: 'mombasa', unit: 'km' });
  assert.deepEqual(parseDistance('How many miles between Paris and London'), { from: 'paris', to: 'london', unit: 'mi' });
});

test('parses population questions', () => {
  assert.equal(parsePopulation('What is the population of Tokyo?'), 'tokyo');
  assert.equal(parsePopulation("What's the population in Mombasa"), 'mombasa');
  assert.equal(parsePopulation('how many people live in Nairobi'), 'nairobi');
  assert.equal(parsePopulation('How big is Osaka?'), 'osaka');
  // "population density formula" is a definition question, not a count.
  assert.equal(parsePopulation('What is the population density formula?'), undefined);
});

test('answers in the unit the question used', () => {
  const km = geoFor('How far is Nairobi from Mombasa?', find);
  assert.equal(km.answer, 'Nairobi, Kenya and Mombasa, Kenya are **440 km** apart (273 miles), as the crow flies.');
  assert.match(km.context, /440 km great-circle distance/);

  const mi = geoFor('How far is Paris from London in miles?', find);
  assert.equal(mi.answer, 'Paris, France and London, United Kingdom are **214 miles** apart (344 km), as the crow flies.');
});

test('answers population with the GeoNames city count', () => {
  assert.equal(geoFor('What is the population of Tokyo?', find).answer,
    'About **8,336,599** people live in Tokyo, Japan (city population, GeoNames).');
  assert.match(geoFor('how many people live in Mombasa', find).context, /metro areas are larger/);
});

test('stays silent rather than guessing', () => {
  assert.equal(geoFor('How far is the Moon from the Earth?', find), undefined, 'unknown places');
  assert.equal(geoFor('How far is Nairobi from Nairobi?', find), undefined, 'same place twice');
  assert.equal(geoFor('How far is Springfield from Tokyo?', find), undefined, 'comparable names');
  // Comparable names are not a guess and not silence: the count is only knowable once the
  // place is chosen, so the answer is the choice, with the populations to choose with.
  assert.match(geoFor('What is the population of Springfield?', find).answer, /^Several places are called Springfield\. Do you mean .*people/);
  assert.equal(geoFor('How far is it?', find), undefined, 'no places named');
  assert.equal(geoFor('What is the capital of Kenya?', find), undefined, 'not a distance question');
});

test('answers a shared name when one city clearly dominates', () => {
  assert.equal(geoFor('What is the population of Portland?', find).answer,
    'About **652,503** people live in Portland, Oregon, United States (city population, GeoNames).');
});

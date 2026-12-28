// Latitude and longitude: a country answers with one rough point ("about"), a city with its
// own coordinates, and the place's richer "coordinates of" answer is left to geography.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latlong } from '../../../server/answers/profile/latlong.js';
import { lookup as countries } from './countries.mjs';

const places = { nairobi: [{ name: 'Nairobi', country: 'Kenya', lat: -1.28, lon: 36.82 }], sydney: [{ name: 'Sydney', country: 'Australia', lat: -33.87, lon: 151.21 }] };
const lookup = (type, term) => (type === 'place' ? places[term] : countries(type, term));

test('a country is one rough point, given as "about"', () => {
  assert.equal(latlong('what is the latitude of kenya', lookup).answer, 'Kenya is at about **1° N** latitude (longitude 38° E).');
  assert.equal(latlong('what is the longitude of japan', lookup).answer, 'Japan is at about **138° E** longitude (latitude 36° N).');
  assert.equal(latlong('what is the latitude and longitude of japan', lookup).answer, 'Japan is at about **36° N, 138° E**.');
});

test('a city is precise, and the hemisphere is in the sign', () => {
  assert.equal(latlong('what is the latitude of nairobi', lookup).answer, 'Nairobi, Kenya is at **1.28° S** latitude (longitude 36.82° E).');
  assert.equal(latlong('sydney s latitude', lookup).answer, 'Sydney, Australia is at **33.87° S** latitude (longitude 151.21° E).');
  assert.equal(latlong('what are the gps coordinates of nairobi', lookup).answer, 'Nairobi, Kenya is at **1.28° S, 36.82° E**.');
});

test('"the coordinates of a city" belongs to geography, which says more', () => {
  assert.equal(latlong('what are the coordinates of nairobi', lookup), undefined);
});

test('a place the pack does not hold stays silent', () => {
  assert.equal(latlong('what is the latitude of narnia', lookup), undefined);
});

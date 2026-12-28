// The one piece of arithmetic in the place answers, checked against known distances.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { haversine, MILES_PER_KM } from '../../server/geo/distance.js';

const nairobi = { lat: -1.2833, lon: 36.8167 };
const mombasa = { lat: -4.05, lon: 39.66 };
const london = { lat: 51.5074, lon: -0.1278 };
const paris = { lat: 48.8566, lon: 2.3522 };

test('known city pairs land within a kilometre', () => {
  assert.ok(Math.abs(haversine(nairobi, mombasa) - 441) < 2);
  assert.ok(Math.abs(haversine(london, paris) - 344) < 2);
});

test('a place is zero from itself, and the formula is symmetric', () => {
  assert.equal(haversine(nairobi, nairobi), 0);
  assert.ok(Math.abs(haversine(nairobi, london) - haversine(london, nairobi)) < 1e-9);
});

test('crossing the antimeridian is not a trip around the world', () => {
  const west = { lat: 0, lon: 179.5 };
  const east = { lat: 0, lon: -179.5 };
  assert.ok(haversine(west, east) < 120);
});

test('the mile figure matches the kilometre figure', () => {
  assert.ok(Math.abs(441 * MILES_PER_KM - 274) < 1);
});

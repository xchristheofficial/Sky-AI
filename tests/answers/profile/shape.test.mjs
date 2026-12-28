// Landlocked, in the UN, its domain, and where it sits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shape } from '../../../server/answers/profile/shape.js';
import { lookup } from './countries.mjs';

test('landlocked is answered both ways', () => {
  assert.equal(shape('is kenya landlocked', lookup).answer, 'Kenya is **not landlocked**.');
  assert.equal(shape('is japan a landlocked country', lookup).answer, 'Japan is **not landlocked**.');
  const landlocked = () => ({ name: 'Uganda', landlocked: true });
  assert.equal(shape('is uganda landlocked', landlocked).answer, 'Uganda is **landlocked**.');
});

test('UN membership', () => {
  assert.match(shape('is kenya a member of the united nations', lookup).answer, /^Yes — Kenya is a \*\*member of the United Nations\*\*\./);
  const observer = () => ({ name: 'Vatican City', unMember: false });
  assert.match(shape('is the vatican city a member of the un', observer).answer, /^No — Vatican City is \*\*not a member/);
});

test('the internet domain', () => {
  assert.equal(shape('what is the domain of kenya', lookup).answer, 'The internet domain for Kenya is **.ke**.');
  assert.equal(shape('what tld does japan have', lookup).answer, 'The internet domain for Japan is **.jp**.');
});

test('coordinates read as degrees with a hemisphere', () => {
  assert.equal(shape('what are the coordinates of kenya', lookup).answer, 'Kenya sits at **1° N, 38° E**, in Eastern Africa.');
  const south = () => ({ name: 'Nowhere', at: [-33.9, -18.4] });
  assert.equal(shape('coordinates of nowhere', south).answer, 'Nowhere sits at **33.9° S, 18.4° W**.');
});

test('a field the pack does not hold stays silent', () => {
  assert.equal(shape('is narnia landlocked', lookup), undefined);
  assert.equal(shape('what is the domain of narnia', lookup), undefined);
});

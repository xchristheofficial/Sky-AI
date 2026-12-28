// "Is Egypt in Africa?" — yes or no, never a hedge, and only for a country the pack knows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { membership } from '../../server/answers/membership.js';

const countries = { egypt: { name: 'Egypt', continent: 'Africa' }, japan: { name: 'Japan', continent: 'Asia' }, kenya: { name: 'Kenya' } };
const lookup = (type, term) => (type === 'country' ? countries[term] : undefined);

test('confirms and corrects a continent', () => {
  assert.equal(membership('is egypt in africa', lookup).answer, 'Yes, Egypt is in **Africa**.');
  assert.equal(membership('is egypt in asia', lookup).answer, 'No, Egypt is in **Africa**.');
});

test('answers a country with no continent, a country it does not know, and a non-question', () => {
  assert.equal(membership('is kenya in africa', lookup), undefined);
  assert.equal(membership('is atlantis in europe', lookup), undefined);
  assert.equal(membership('what is egypt', lookup), undefined);
});

test('oceania matches the source spelling australasia', () => {
  const lookup2 = () => ({ name: 'Fiji', continent: 'Australasia' });
  assert.match(membership('is fiji in oceania', lookup2).answer, /^Yes/);
});

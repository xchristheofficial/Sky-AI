// Official name, demonym, and the name in another language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { naming } from '../../../server/answers/profile/naming.js';
import { lookup } from './countries.mjs';

test('the official name is quoted in full', () => {
  assert.equal(naming('what is the official name of kenya', lookup).answer, 'The official name of Kenya is the **Republic of Kenya**.');
  assert.equal(naming('official name of kenya', lookup).answer, 'The official name of Kenya is the **Republic of Kenya**.');
  // Japan's official name is its common name, so there is nothing extra to say.
  assert.equal(naming('what is the official name of japan', lookup), undefined);
});

test('what the people are called', () => {
  assert.equal(naming('what is a person from kenya called', lookup).answer, 'A person from Kenya is **Kenyan**.');
  assert.equal(naming('what do you call someone from japan', lookup).answer, 'A person from Japan is **Japanese**.');
  assert.equal(naming('demonym of kenya', lookup).answer, 'A person from Kenya is **Kenyan**.');
});

test('the name in another language, in that language where the script differs', () => {
  assert.equal(naming('what is kenya called in french', lookup).answer, 'In French, Kenya is **Kenya**.');
  assert.equal(naming('what is kenya called in japanese', lookup).answer, 'In Japanese, Kenya is **ケニア**.');
  assert.equal(naming('how do you say japan in french', lookup).answer, 'In French, Japan is **Japon**.');
});

test('a language the pack does not translate stays silent', () => {
  assert.equal(naming('what is kenya called in swahili', lookup), undefined);
  assert.equal(naming('what is narnia called in french', lookup), undefined);
});

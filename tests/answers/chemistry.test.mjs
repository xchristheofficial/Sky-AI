// Symbol, atomic number, protons, electrons, configuration — all from one packed record.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chemistry } from '../../server/answers/chemistry.js';

// Exactly as PubChem exports it: the subshell order is the source's, not the textbook's,
// and it is not "corrected" here.
const gold = { name: 'Gold', symbol: 'Au', number: 79, configuration: '[Xe]6s1 4f14 5d10' };
const hydrogen = { name: 'Hydrogen', symbol: 'H', number: 1, configuration: '1s1' };
const lookup = (type, term) => (type === 'element' ? { gold, au: gold, hydrogen, h: hydrogen }[term] : undefined);

test('the shapes people type reach the same record', () => {
  assert.equal(chemistry('what is the chemical symbol for gold', lookup).answer, 'The chemical symbol for gold is **Au**.');
  assert.match(chemistry('what is the atomic number of gold', lookup).answer, /^\*\*Gold\*\* \(Au\) has atomic number \*\*79\*\*/);
  // An atomic number is looked up by number, not by name: the pack is indexed both ways.
  const byNumber = (type, term) => (type === 'element' ? (term === '79' ? gold : undefined) : undefined);
  assert.match(chemistry('what element has atomic number 79', byNumber).answer, /\*\*Gold\*\*/);
});

test('protons and electrons read as counts, with the singular right', () => {
  assert.match(chemistry('how many protons does gold have', lookup).answer, /79 protons/);
  assert.match(chemistry('how many electrons does hydrogen have', lookup).answer, /1\s?electron\*\*/);
});

test('configuration and an unknown element', () => {
  assert.equal(chemistry('electron configuration of gold', lookup).answer,
    'The electron configuration of gold (Au) is **[Xe]6s1 4f14 5d10**.');
  assert.equal(chemistry('what is the symbol for unobtainium', lookup), undefined);
});

// The swarm end to end, against the real readers and a fixture lookup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readerMembers, swarm, WEIGHTS } from '../../server/swarm/index.js';

const countries = {
  kenya: { name: 'Kenya', capital: 'Nairobi', currency: 'Kenyan Shilling', continent: 'Africa', area: 580367, borders: ['Uganda'], demonym: 'Kenyan', landlocked: false, at: [1, 38] },
};
const elements = { gold: { name: 'Gold', symbol: 'Au', number: 79 } };
const lookup = (type, term, exact) => (type === 'country' ? countries[term] : type === 'element' ? elements[term] : type === 'place' ? (exact ? undefined : [{ name: 'Nairobi', country: 'Kenya', population: 2750547 }]) : undefined);

test('every reader is a member, with an editorial weight', () => {
  const members = readerMembers('what is the capital of kenya', lookup);
  assert.deepEqual(members.map(m => m.id), Object.keys(WEIGHTS));
  assert.ok(members.every(m => typeof m.run === 'function' && m.weight > 0));
});

test('one reader speaking is an answer, and the trace says who', async () => {
  const result = await swarm('what is the capital of kenya', { lookup });
  assert.equal(result.kind, 'answer');
  assert.match(result.answer, /Nairobi/);
  assert.match(result.trace, /geography .*Nairobi/);
  assert.match(result.trace, /→ answer/);
});

test('a question outside the pack leaves the swarm silent', async () => {
  const result = await swarm('who wrote hamlet', { lookup });
  assert.equal(result.kind, 'silent');
  assert.deepEqual(result.proposals, []);
});

test('a split between readers becomes a question, not a guess', async () => {
  const members = [
    { id: 'one', weight: 1, run: () => ({ answer: 'Nairobi' }) },
    { id: 'two', weight: 1, run: () => ({ answer: 'Mombasa' }) },
    { id: 'three', weight: 0.2, run: () => undefined },
  ];
  const result = await swarm('anything', { members });
  assert.equal(result.kind, 'ask');
  assert.equal(result.options.length, 2);
});

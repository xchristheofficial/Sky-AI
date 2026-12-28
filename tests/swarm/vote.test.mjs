// Agreement is counted by weight, and markup is not an argument.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameClaim, tally } from '../../server/swarm/vote.js';

test('the same claim written differently counts as one', () => {
  assert.equal(sameClaim('The capital of Kenya is **Nairobi**.'), sameClaim('the capital of kenya is nairobi'));
  const groups = tally([
    { id: 'a', weight: 2, answer: 'Nairobi' },
    { id: 'b', weight: 1, answer: '**Nairobi**.' },
    { id: 'c', weight: 1, answer: 'Mombasa' },
  ]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].weight, 3);
  assert.deepEqual(groups[0].members, ['a', 'b']);
});

test('the shown answer keeps its markup', () => {
  const [group] = tally([{ id: 'a', answer: 'The capital is **Nairobi**.' }]);
  assert.equal(group.answer, 'The capital is **Nairobi**.');
});

test('the strongest claim leads, and a tie goes to the one more members agree on', () => {
  const groups = tally([
    { id: 'a', weight: 1, answer: 'x' },
    { id: 'b', weight: 1, answer: 'x' },
    { id: 'c', weight: 2, answer: 'y' },
    { id: 'd', weight: 1, answer: 'z' },
  ]);
  assert.deepEqual(groups.map(g => [g.claim, g.weight, g.members.length]), [['x', 2, 2], ['y', 2, 1], ['z', 1, 1]]);
});

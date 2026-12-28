// The fan-out: everyone runs, nobody blocks, and a member that hangs is abandoned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../../server/swarm/dispatch.js';

test('every member that answers is collected, with its weight', async () => {
  const { proposals, failures } = await settle([
    { id: 'a', weight: 2, run: () => ({ answer: 'one' }) },
    { id: 'b', run: () => 'two' },
    { id: 'c', run: () => undefined },
  ]);
  assert.deepEqual(proposals.map(p => [p.id, p.answer, p.weight]), [['a', 'one', 2], ['b', 'two', 1]]);
  assert.deepEqual(failures, [{ id: 'c', reason: 'nothing' }]);
});

test('a member that throws does not take the others down', async () => {
  const { proposals, failures } = await settle([
    { id: 'bad', run: () => { throw new Error('boom'); } },
    { id: 'good', run: () => ({ answer: 'fine' }) },
  ]);
  assert.deepEqual(proposals.map(p => p.id), ['good']);
  assert.deepEqual(failures, [{ id: 'bad', reason: 'boom' }]);
});

test('a member that hangs is abandoned at the deadline', async () => {
  const started = Date.now();
  const { proposals, failures } = await settle([
    { id: 'slow', run: () => new Promise(() => {}) },
    { id: 'quick', run: () => ({ answer: 'here' }) },
  ], { timeout: 30 });
  assert.equal(proposals.length, 1);
  assert.equal(failures[0].reason, 'timeout');
  assert.ok(Date.now() - started < 500);
});

test('concurrency is bounded', async () => {
  let live = 0;
  let peak = 0;
  const member = id => ({
    id,
    run: async () => {
      live++;
      peak = Math.max(peak, live);
      await new Promise(resolve => setTimeout(resolve, 10));
      live--;
      return { answer: id };
    },
  });
  await settle(Array.from({ length: 9 }, (_, at) => member(`m${at}`)), { concurrency: 3 });
  assert.ok(peak <= 3, `peak concurrency was ${peak}`);
});

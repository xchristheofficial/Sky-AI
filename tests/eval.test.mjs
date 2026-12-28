// The scoreboard, enforced. scripts/eval.mjs prints the same cases for humans; this
// fails the build if any of them stops answering — or starts answering something it
// should have left to the model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cases, families } from '../scripts/eval-cases.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const hasPack = existsSync(join(here, '..', 'server', 'knowledge', 'countries.gz'));
const chain = { select: () => chain, order: () => chain, limit: () => chain, abortSignal: async () => ({ data: [], error: null }) };
const ask = (knowledgeFor, text) => knowledgeFor({ from: () => chain }, [{ role: 'user', text }], new Date('2026-06-15T12:00:00Z'), 'UTC');

test('every scoreboard case still behaves', { skip: !hasPack && 'run npm run build:knowledge first' }, async () => {
  const { knowledgeFor } = await import('../server/knowledge.js');
  const failures = [];
  for (const testCase of cases) {
    const reply = await ask(knowledgeFor, testCase.q);
    if (testCase.silent) {
      if (reply !== undefined) failures.push(`${testCase.q}\n    expected silence, got: ${reply.answer ?? reply.context}`);
      continue;
    }
    if (!reply) {
      failures.push(`${testCase.q}\n    expected a reference answer, got none`);
      continue;
    }
    if (testCase.answer !== undefined && reply.answer !== testCase.answer) {
      failures.push(`${testCase.q}\n    expected: ${testCase.answer}\n    got:      ${reply.answer}`);
    } else if (testCase.matches && !testCase.matches.test(reply.answer ?? '')) {
      failures.push(`${testCase.q}\n    expected ${testCase.matches}, got: ${reply.answer}`);
    } else if (testCase.context && !testCase.context.test(reply.context ?? '')) {
      failures.push(`${testCase.q}\n    expected notes ${testCase.context}, got: ${reply.answer ?? reply.context}`);
    }
  }
  assert.deepEqual(failures, [], `${failures.length} of ${cases.length} scoreboard cases regressed`);
});

test('every case file is indexed by one family, and no family lists a case twice', () => {
  const files = cases.map(testCase => testCase.file);
  const listed = Object.values(families).flat();
  assert.deepEqual([...listed].sort(), [...files].sort(), 'families.json lists exactly the cases that exist');
  assert.equal(new Set(listed).size, listed.length, 'a case belongs to one family');
  for (const [name, group] of Object.entries(families)) assert.ok(group.length, `${name} has cases`);
});

test('a case is data: every file parses to a question and an expectation', () => {
  for (const testCase of cases) {
    assert.ok(testCase.q && typeof testCase.q === 'string', `${testCase.file} has a question`);
    const expectations = [testCase.answer !== undefined, testCase.matches, testCase.context, testCase.silent].filter(Boolean);
    assert.ok(expectations.length >= 1, `${testCase.file} expects something`);
  }
});

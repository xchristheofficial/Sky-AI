#!/usr/bin/env node
/**
 * Prints the capability scoreboard: how many real questions Sky answers from the
 * reference pack alone, and where it correctly stands aside for the language model.
 *
 *   npm run eval
 *
 * tests/eval.test.mjs runs the same cases, so a regression fails the build rather than
 * only showing up here.
 */
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cases, families } from './eval-cases.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(join(root, 'server', 'knowledge'))) {
  console.error('No pack found. Run `npm run build:knowledge` first.');
  process.exit(1);
}

const { knowledgeFor } = await import(pathToFileURL(join(root, 'server', 'knowledge.js')).href);
const chain = { select: () => chain, order: () => chain, limit: () => chain, abortSignal: async () => ({ data: [], error: null }) };

export function judge(reply, expectation) {
  if (expectation.silent) return reply === undefined ? '' : `expected no reference answer, got: ${reply.answer ?? reply.context}`;
  if (!reply) return 'expected a reference answer, got none';
  if (expectation.context) {
    if (expectation.context.test(reply.context ?? '')) return '';
    return `expected notes matching ${expectation.context}, got: ${reply.answer ?? reply.context}`;
  }
  if (expectation.answer !== undefined) return reply.answer === expectation.answer ? '' : `got: ${reply.answer}`;
  if (expectation.matches) return expectation.matches.test(reply.answer ?? '') ? '' : `got: ${reply.answer}`;
  return '';
}

let passed = 0;
const failures = [];
const started = performance.now();
for (const testCase of cases) {
  // A fixed clock: "how many days until 31 December" must score the same tomorrow.
  const reply = await knowledgeFor({ from: () => chain }, [{ role: 'user', text: testCase.q }], new Date('2026-06-15T12:00:00Z'), 'UTC');
  const problem = judge(reply, testCase);
  if (problem) failures.push({ ...testCase, problem });
  else passed++;
}
const duration = Math.round(performance.now() - started);

// The cases are stored one per file, so the section each belongs to comes from
// families.json — the report still reads as the list it used to be.
const familyOf = new Map(Object.entries(families).flatMap(([name, files]) => files.map(file => [file, name])));
const width = Math.max(...cases.map(testCase => testCase.q.length));
let section = '';
for (const testCase of cases) {
  const family = familyOf.get(testCase.file);
  if (family && family !== section) {
    section = family;
    console.log(`\n${section}`);
  }
  const failure = failures.find(item => item.q === testCase.q);
  const mark = failure ? '✗' : '✓';
  const detail = failure ? `  ${failure.problem}` : '';
  console.log(`  ${mark} ${testCase.q.padEnd(width)}${detail}`);
}
console.log(`\n${passed}/${cases.length} cases answered from the pack in ${duration} ms (${(duration / cases.length).toFixed(1)} ms each)`);
if (failures.length) {
  console.log(`\n${failures.length} failing:`);
  for (const failure of failures) console.log(`  ${failure.q}\n    ${failure.problem}`);
  process.exitCode = 1;
}

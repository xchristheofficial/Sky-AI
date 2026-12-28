#!/usr/bin/env node
/**
 * Measures what the sharded pack actually buys, on this machine.
 *
 *   npm run bench:knowledge
 *
 * The pack used to be one 5.8 MB file that inflated to 25 MB on the first factual
 * question a container saw. "single blob" rebuilds exactly that here, so the numbers
 * are comparable rather than remembered. "cold question" imports server/knowledge.js
 * fresh and asks one question, which is the path a serverless request takes.
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pack = join(root, 'server', 'knowledge');

if (!existsSync(pack)) {
  console.error('No pack found. Run `npm run build:knowledge` first.');
  process.exit(1);
}

const files = dir => readdirSync(dir, { withFileTypes: true })
  .flatMap(item => item.isDirectory() ? files(join(dir, item.name)) : [join(dir, item.name)]);

const median = (label, run, times = 5) => {
  const timings = [];
  for (let i = 0; i < times; i++) {
    const started = performance.now();
    run();
    timings.push(performance.now() - started);
  }
  timings.sort((a, b) => a - b);
  const value = timings[Math.floor(times / 2)];
  console.log(`  ${label.padEnd(34)} ${value.toFixed(1).padStart(6)} ms`);
  return value;
};

const shards = files(pack);
const inflated = shards.reduce((n, file) => n + gunzipSync(readFileSync(file)).length, 0);

console.log(`pack  ${shards.length} shards, ${(inflated / 1048576).toFixed(1)} MB inflated, ` +
  `${(shards.reduce((n, file) => n + statSync(file).size, 0) / 1048576).toFixed(2)} MB on disk\n`);

console.log('inflation (first factual question in a container)');
const single = gzipSync(Buffer.concat(shards.map(file => gunzipSync(readFileSync(file)))), { level: 9 });
median('single blob, as it used to be', () => gunzipSync(single));
median('every shard, if all were needed', () => shards.forEach(file => gunzipSync(readFileSync(file))));
median('one place bucket (places/m)', () => gunzipSync(readFileSync(join(pack, 'places', 'm.gz'))));
median('countries', () => gunzipSync(readFileSync(join(pack, 'countries.gz'))));
console.log('');

const knowledge = join(root, 'server', 'knowledge.js');
const chain = { select: () => chain, order: () => chain, limit: () => chain, abortSignal: async () => ({ data: [], error: null }) };
let version = 0;

async function cold(text) {
  const started = performance.now();
  const { knowledgeFor } = await import(pathToFileURL(knowledge).href + '?bench' + version++);
  const answer = await knowledgeFor({ from: () => chain }, [{ role: 'user', text }]);
  return { ms: performance.now() - started, answer: answer?.answer ?? answer?.context?.split('\n')[0] ?? '(handed to the model)' };
}

console.log('cold questions (import + lookup + answer)');
const questions = [
  'What is the capital of Kenya?',
  'What currency does Switzerland use?',
  'Where is Mombasa?',
  'Where is Austin?',
  'What is the population of Tokyo?',
  'How far is Nairobi from Mombasa?',
  'What is the symbol for gold?',
  'Define serendipity',
  'What time is it in Tokyo?',
  'What time is it in Kenya?',
  'What time zone is Tokyo in?',
  'What is the atomic mass of gold?',
  'Which countries speak Swahili?',
  'What is the capital and currency of Kenya?',
  'What is the capital of kenyaa?',
];

let total = 0;
for (const question of questions) {
  const { ms, answer } = await cold(question);
  total += ms;
  console.log(`  ${ms.toFixed(1).padStart(6)} ms  ${question.padEnd(34)} ${answer.slice(0, 58)}`);
}
console.log(`\n  average ${(total / questions.length).toFixed(1)} ms per cold question`);

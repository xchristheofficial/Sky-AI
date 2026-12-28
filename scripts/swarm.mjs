#!/usr/bin/env node
/**
 * Ask one question of every reader at once and show what each of them said.
 *
 *   npm run swarm -- "what countries border kenya"
 *   npm run swarm -- --parts "what is the capital, currency and area of kenya"
 *
 * This is the debugging tool for the reference layer: when an answer looks wrong, the trace
 * says whether a reader disagreed, whether one was silent, and what the arbitration was.
 */
import { swarm } from '../server/swarm/index.js';
import { explode } from '../server/swarm/parts.js';
import { cleanQuestion } from '../server/text/question.js';

const args = process.argv.slice(2);
const parts = args[0] === '--parts';
const question = (parts ? args.slice(1) : args).join(' ').trim();
if (!question) {
  console.error('Usage: npm run swarm -- "what countries border kenya"');
  process.exit(2);
}

const cleaned = cleanQuestion(question);
if (parts) {
  const split = explode(cleaned);
  console.log(split ? JSON.stringify(split, null, 2) : 'not a compound question');
  process.exit(0);
}

const result = await swarm(cleaned);
console.log(result.trace);
console.log(`\n${result.kind === 'answer' ? result.answer : result.kind === 'ask' ? 'asks for a choice' : 'hands the question to the model'}`);

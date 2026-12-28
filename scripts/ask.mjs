#!/usr/bin/env node
/**
 * Ask Sky anything, from the terminal, and see where the answer came from.
 *
 *   npm run ask -- "what is the capital of Kenya"
 *   npm run ask -- "how many days until 31 December 2026"
 *   npm run ask -- "write a haiku about rain"
 *
 * The point is not to replace the app: it is to show, for any question at all, whether it is
 * answered exactly, answered from the pack, or handed to the model — and, in the last case,
 * what the model would be given. A question that ends in "→ model" is not a failure: it is
 * the half of the work a reference layer cannot do.
 */
import { knowledgeFor } from '../server/knowledge.js';
import { quickAnswer } from '../server/quick/index.js';
import { promptFor } from '../server/prompt.js';
import { swarm } from '../server/swarm/index.js';
import { cleanQuestion } from '../server/text/question.js';

const args = process.argv.slice(2);
const question = args.join(' ').trim();
if (!question) {
  console.error('Usage: npm run ask -- "your question"');
  process.exit(2);
}

const now = new Date();
const zone = process.env.TZ || 'UTC';
const started = Date.now();

const exact = quickAnswer(question, { now, zone });
const reference = exact ?? await knowledgeFor(null, [{ role: 'user', text: question }], now, zone);

if (reference?.answer) {
  const kind = exact ? 'exact' : 'reference';
  console.log(`question   ${question}`);
  console.log(`answered   ${kind}${reference.label ? ` · ${reference.label}` : ''}`);
  console.log(`answer     ${reference.answer.replace(/\n/g, '\n           ')}`);
  if (reference.link) console.log(`source     ${reference.link}`);
  console.log(`time       ${Date.now() - started} ms`);
  process.exit(0);
}

// Nothing in the reference layer. Show what the model would receive, and why.
const turns = [{ role: 'user', text: question }];
const prompt = promptFor(turns, 'Answer the question.', '', false, false, false, reference?.context);
const trace = await swarm(cleanQuestion(question));

console.log(`question   ${question}`);
console.log('answered   model — no exact answer and no packed fact');
console.log(`prompt     ${prompt.length} characters of ChatML, ${turns.length} turn`);
if (reference?.context) console.log(`notes      ${reference.context.slice(0, 240)}${reference.context.length > 240 ? '…' : ''}`);
else console.log('notes      none: the pack has nothing on this, and the model answers unaided');
console.log(`readers    ${trace.kind}: ${trace.reason}`);
console.log('           (run `npm run swarm -- "…"` for the whole fan-out)');

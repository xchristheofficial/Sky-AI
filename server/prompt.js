// The prompt is the product: it decides how a 1–2B model answers.
//
// text.js   — ChatML-safe strings and one-line summaries
// digest.js — the recap of turns that fell out of the budget
// rules.js  — what counts as evidence for this request
// system.js — the system turn and the assembled prompt
export { systemPrompt, promptFor } from './prompt/system.js';
export { digest } from './prompt/digest.js';
export { evidenceRules } from './prompt/rules.js';
export { clean } from './prompt/text.js';

// Local time, dates and zones, answered from the packed IANA zones instead of guessed by
// the model, so "what time is it in Tokyo" needs no network and no inference at all.
//
// ask.js    — the question shapes
// place.js  — which place is meant, including a country's capital
// zones.js  — zone strings and what they describe right now
// answers.js— the two answers
export { parseClock, parseZone } from './clock/ask.js';
export { validZone } from './clock/zones.js';
export { clockFor, zoneFor } from './clock/answers.js';

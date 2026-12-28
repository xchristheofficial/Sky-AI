// "Capital, currency and area of Kenya" is three questions. splitCompound handles the
// common two-part shape; this generalises it to as many parts as the question names, so the
// swarm can fan out over all of them and join only the answers that exist.
//
// The question arrives folded (no commas, no capitals), so the field list is segmented by
// longest match rather than split on punctuation: "capital currency and area" is three
// fields, "capital city" is one.
import { splitCompound } from '../answers/compound.js';

const FIELDS = [
  'official name', 'capital city', 'calling code', 'dialing code', 'atomic number', 'electron configuration',
  'capital', 'currency', 'continent', 'area', 'population', 'language', 'demonym', 'symbol', 'number',
];

const SPLIT = /^(?:(?:what|which) (?:is|are) )?(?:the )?(.+?) (?:of|in|for) (.+)$/;

/** Segment a folded field list into known fields, longest phrase first. */
export function segment(text) {
  const words = text.replace(/\b(?:and|the)\b/g, ' ').split(/\s+/).filter(Boolean);
  const fields = [];
  for (let at = 0; at < words.length;) {
    const two = words.slice(at, at + 2).join(' ');
    const one = words[at];
    if (FIELDS.includes(two)) {
      fields.push(two);
      at += 2;
    } else if (FIELDS.includes(one)) {
      fields.push(one);
      at += 1;
    } else {
      return undefined;
    }
  }
  return fields;
}

/** @returns {string[]|undefined} one complete question per named field, or undefined */
export function explode(q) {
  const match = q.match(SPLIT);
  if (match) {
    const fields = segment(match[1]);
    // A field list longer than four is a list, not a question: splitting it either way
    // would invent a shape ("capital continent currency area" is not a fact).
    if (fields?.length > 4) return undefined;
    if (fields?.length > 1 && match[2].length <= 60) {
      return [...new Set(fields)].map(field => `what is the ${field} of ${match[2]}`);
    }
  }
  return splitCompound(q);
}

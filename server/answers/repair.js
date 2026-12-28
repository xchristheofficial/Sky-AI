// The words that decide which answerer runs. A misspelling here is not a typo in the
// subject, it is the question being lost, so it is repaired before the answerers give
// up — but only for words the dictionary does not already know, so "county" is never
// rewritten into "country".
import { distance } from '../fuzzy.js';
import { lookup as packLookup } from '../pack/index.js';

const INTENT = [
  'capital', 'currency', 'continent', 'population', 'element', 'symbol', 'atomic',
  'configuration', 'electronic', 'protons', 'electrons', 'coordinates', 'definition',
  'meaning', 'distance',
];

// "capitol" is a real word (a building) and the most common misspelling of "capital",
// so distance alone cannot catch it.
const CONFUSED = { capitol: 'capital', capitols: 'capitals' };

/** How many words may be inspected before the repair gives up. */
const PATIENCE = 12;

export function repairIntent(q, lookup = packLookup) {
  let changed = false;
  let looked = 0;
  const repaired = q.split(' ').map(word => {
    if (word.length < 5 || INTENT.includes(word)) return word;
    if (CONFUSED[word] && q.includes(`${word} of `)) {
      changed = true;
      return CONFUSED[word];
    }
    if (looked++ > PATIENCE || lookup('word', word, true)) return word;
    for (const intent of INTENT) {
      if (Math.abs(intent.length - word.length) <= 1 && distance(word, intent, 1) === 1) {
        changed = true;
        return intent;
      }
    }
    return word;
  });
  return changed ? repaired.join(' ') : undefined;
}

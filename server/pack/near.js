// Typo tolerance, spent only after an exact miss. The intended term is almost always a
// line or two from the insertion point in a sorted shard, so the neighbourhood is read
// and scored with the same bounded edit distance the fuzzy module uses everywhere.
import { distance } from '../fuzzy.js';
import { row, seek } from './bytes.js';

/** Lines inspected in each direction. Beyond this the correction is a guess. */
const REACH = 24;

export function near(data, key, term, limit) {
  const { start } = seek(data, key);
  let best;
  let at = start;
  for (let seen = 0; seen < REACH && at > 0; seen++) {
    at = data.lastIndexOf(10, at - 2) + 1;
    if (at <= 0) break;
    const candidate = row(data, at);
    const gap = distance(candidate.term, term, limit);
    if (gap <= limit && (!best || gap < best.gap)) best = { gap, candidate };
    if (best?.gap === 1) break;
  }
  at = start;
  for (let seen = 0; seen < REACH && at < data.length; seen++) {
    const candidate = row(data, at);
    const gap = distance(candidate.term, term, limit);
    if (gap <= limit && (!best || gap < best.gap)) best = { gap, candidate };
    if (best?.gap === 1) break;
    at = candidate.end;
  }
  return best?.candidate;
}

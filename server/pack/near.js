// Typo tolerance, spent only after an exact miss. The intended term is almost always a
// line or two from the insertion point in a sorted shard, so the neighbourhood is read
// and scored with the same bounded edit distance the fuzzy module uses everywhere.
//
// The walk includes the very first row of a shard: stopping "at the edge" would make a
// typo of the alphabetically-first term uncorrectable.
import { distance } from '../fuzzy.js';
import { row, seek } from './bytes.js';

/** Lines inspected in each direction. Beyond this the correction is a guess. */
const REACH = 24;

export function near(data, key, term, limit) {
  if (!data.length) return undefined;
  const { start } = seek(data, key);
  // The insertion point can be the end of the buffer; the walk starts at the last row.
  const last = data.lastIndexOf(10, data.length - 2) + 1;
  let best;
  const score = candidate => {
    const gap = distance(candidate.term, term, limit);
    if (gap <= limit && (!best || gap < best.gap)) best = { gap, candidate };
    return best?.gap === 1;
  };

  let at = Math.min(start, last);
  for (let seen = 0; seen <= REACH; seen++) {
    if (score(row(data, at))) return best.candidate;
    if (at === 0) break;
    const previous = data.lastIndexOf(10, at - 2);
    at = previous < 0 ? 0 : previous + 1;
  }

  at = Math.min(start, last);
  for (let seen = 0; seen <= REACH && at < data.length; seen++) {
    const candidate = row(data, at);
    if (score(candidate)) return best.candidate;
    at = candidate.end;
  }
  return best?.candidate;
}

// Superlatives, comparisons and counts: the three questions the pack answers that no single
// row can, because they are about the whole set rather than about one name.
import { SHAPES as CITIES_AND_COUNTRIES, superlative } from './superlative.js';
import { SHAPES as COMPARISONS, compare } from './compare.js';
import { SHAPES as COUNTS, counts } from './counts.js';

export function rankingAnswer(q, lookup) {
  return superlative(q, lookup) ?? compare(q, lookup) ?? counts(q, lookup);
}

/** Shapes that ask for one checkable fact about the whole pack: silence is the answer when
 * the pack cannot count or rank the thing named. */
export const RANKING_SHAPES = [...CITIES_AND_COUNTRIES, ...COMPARISONS, ...COUNTS];

// Country profiles: area, neighbours, names, and the small political facts. One question in
// four about a country is one of these, and none of it needs the model.
import { areaOf, SHAPES as AREA } from './area.js';
import { borders, SHAPES as BORDERS } from './borders.js';
import { naming, SHAPES as NAMING } from './naming.js';
import { latlong, SHAPES as LATLONG } from './latlong.js';
import { shape, SHAPES as SHAPE } from './shape.js';

export function profileAnswer(q, lookup) {
  return areaOf(q, lookup) ?? borders(q, lookup) ?? naming(q, lookup) ?? shape(q, lookup) ?? latlong(q, lookup);
}

/**
 * The shapes that ask for a single checkable fact about a country. A country the pack does
 * not hold must leave the question to the model rather than get notes about its words —
 * the same rule capital and currency follow.
 */
export const PROFILE_SHAPES = [...AREA, ...BORDERS, ...NAMING, ...SHAPE, ...LATLONG];

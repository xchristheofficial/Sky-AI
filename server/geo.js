// Distance and population answers built from the packed place records. Both come straight
// from GeoNames (coordinates, city population), so the only arithmetic is the great-circle
// formula — nothing is estimated by a model.
//
// ask.js     — the question shapes
// places.js  — one place from a name, or nothing when the ambiguity is real
// distance.js— the great-circle formula
// answers.js — the two answers
export { parseDistance, parsePopulation } from './geo/ask.js';
export { placeLabel } from './geo/places.js';
export { haversine } from './geo/distance.js';
export { geoFor } from './geo/answers.js';

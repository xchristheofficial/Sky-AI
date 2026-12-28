// Country details, element properties and word relations, all read from the packed
// reference shards. Each reader takes the lookup function so it can be tested without a
// pack, and returns the same { answer, context, label, link } shape as knowledge.js.
// Nothing here estimates: if the field is missing, the answer is silence.
export { countryFacts } from './facts/country.js';
export { elementFacts } from './facts/element.js';
export { relationFacts } from './facts/relation.js';
export { FACT_SHAPES } from './facts/shapes.js';

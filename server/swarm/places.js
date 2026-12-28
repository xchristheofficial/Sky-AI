// "Several places are called Springfield" is a question the reader can only answer with a
// region name. The swarm gives it something better: each candidate with the facts that
// tell it apart, so the next message can be one word.
import { join } from '../answers/profile/country.js';

export const describe = place => {
  const where = [place.region, place.country].filter(Boolean).join(', ');
  const size = place.population ? ` (${new Intl.NumberFormat('en').format(place.population)} people)` : '';
  // The city name comes first: "Missouri, United States" is a state, not a Springfield.
  return where ? `**${place.name}, ${where}**${size}` : `**${place.name}**`;
};

export function disambiguate(places) {
  const shown = places.slice(0, 3).map(place => ({ id: `${place.name}, ${[place.region, place.country].filter(Boolean).join(', ')}`, name: place.name, place }));
  return {
    answer: `Several places are called ${shown[0].name}. Do you mean ${join([...shown.map(entry => describe(entry.place)), 'another location'], 'disjunction')}?`,
    candidates: shown,
  };
}

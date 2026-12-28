// The two place answers, built from the packed GeoNames records.
import { MILES_PER_KM, haversine } from './distance.js';
import { placeLabel, unambiguous } from './places.js';
import { disambiguate } from '../swarm/places.js';
import { parseDistance, parsePopulation } from './ask.js';

const commas = n => String(n).replace(/\B(?=(?:\d{3})+(?!\d))/g, ',');

/**
 * Distance ("how far is Nairobi from Mombasa", "distance between Tokyo and Osaka")
 * and population ("what is the population of Lima") answers.
 * @param {string} text   the user's message
 * @param {(name: string) => any} find  resolves a name to packed place record(s)
 */
export function geoFor(text, find) {
  const distance = parseDistance(text);
  if (distance) {
    const from = unambiguous(find(distance.from));
    const to = unambiguous(find(distance.to));
    // Two cities 40 km apart that share a name would otherwise look "close" for the
    // wrong reason, so a failed lookup is always silence, never a guess.
    if (!from || !to || from === to) return undefined;
    const km = Math.round(haversine(from, to));
    const mi = Math.round(km * MILES_PER_KM);
    const primary = distance.unit === 'mi' ? `${commas(mi)} miles` : `${commas(km)} km`;
    const secondary = distance.unit === 'mi' ? `${commas(km)} km` : `${commas(mi)} miles`;
    return {
      answer: `${placeLabel(from)} and ${placeLabel(to)} are **${primary}** apart (${secondary}), as the crow flies.`,
      context: `${placeLabel(from)} (${from.lat}, ${from.lon}) to ${placeLabel(to)} (${to.lat}, ${to.lon}): ${km} km great-circle distance.`,
      label: 'GeoNames coordinates',
    };
  }
  const population = parsePopulation(text);
  if (!population) return undefined;
  const found = find(population);
  const place = unambiguous(found);
  // Two Amesburys of 18,000 and 10,000 are not a typo: ask which one, with the numbers,
  // the same way "where is" does. Silence here would look like the pack never heard of it.
  if (!place) {
    if (Array.isArray(found) && found.length > 1 && found.every(entry => entry?.population)) {
      return { answer: disambiguate(found).answer, context: found.slice(0, 3).map(entry => `${placeLabel(entry)}: ${entry.population}`).join('; '), label: 'GeoNames' };
    }
    return undefined;
  }
  if (!place.population) return undefined;
  return {
    answer: `About **${commas(place.population)}** people live in ${placeLabel(place)} (city population, GeoNames).`,
    context: `${placeLabel(place)}: population ${place.population} in the GeoNames city record (city proper; metro areas are larger).`,
    label: 'GeoNames population',
  };
}

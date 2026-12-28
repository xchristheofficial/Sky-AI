// Distance and population answers built from the packed place records. Both come
// straight from GeoNames (coordinates, city population), so the only arithmetic here
// is the great-circle formula — nothing is estimated by a model.

const EARTH_RADIUS_KM = 6371.0088;
const MILES_PER_KM = 0.621371192;
const UNIT = '(miles|mi|kilometers|kilometres|km)';

const commas = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const miles = pattern => /miles?|mi/.test(pattern ?? '');

const tidy = text => String(text ?? '').trim().toLowerCase()
  .replace(/[?!.;,]+$/, '')
  .replace(/\s+/g, ' ')
  .replace(/[’']s\b/g, ' s');

/** Where a place sits, for a reader: "Tokyo, Japan". */
export const placeLabel = place => [place.name, place.region, place.country].filter(Boolean).join(', ');

export function haversine(a, b) {
  const rad = value => (value * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

// A name shared by several places is only answered when one clearly dominates, the
// same 8x rule the "where is" answerer uses. Otherwise the city ambiguity is real and
// the model should ask.
function unambiguous(found) {
  if (!found) return undefined;
  if (!Array.isArray(found)) return found;
  const [top, next] = found;
  if (!top) return undefined;
  if (next && (top.population ?? 0) < (next.population ?? 0) * 8) return undefined;
  return top;
}

export function parseDistance(text) {
  const t = tidy(text);
  const twoPlaces = [
    new RegExp(`^from (.+?) (?:to|and) (.+?)(?: in ${UNIT})?$`),
    new RegExp(`^how far (?:is|are) (?:it )?(?:from )?(.+?) (?:from|to) (.+?)(?: in ${UNIT})?$`),
    new RegExp(`^(?:what is |what s )?(?:the )?distance (?:between |from )?(.+?) (?:and|to|from) (.+?)(?: in ${UNIT})?$`),
  ];
  for (const pattern of twoPlaces) {
    const match = t.match(pattern);
    if (!match) continue;
    return { from: match[1].trim(), to: match[2].trim(), unit: miles(match[3]) ? 'mi' : 'km' };
  }
  const asked = t.match(new RegExp(`^how (?:many|much) ${UNIT} (?:is it )?(?:from (.+?) to (.+)|between (.+?) and (.+))$`));
  if (asked) {
    const from = (asked[2] ?? asked[4] ?? '').trim();
    const to = (asked[3] ?? asked[5] ?? '').trim();
    if (from && to) return { from, to, unit: miles(asked[1]) ? 'mi' : 'km' };
  }
}

export function parsePopulation(text) {
  const t = tidy(text);
  const match = t.match(/^(?:what(?: s| is)? )?(?:the )?population (?:of|in) (.+)$/)
    ?? t.match(/^how many people (?:live|are there) in (.+)$/)
    ?? t.match(/^how (?:big|large) is (.+)$/);
  const place = match?.[1]?.trim();
  return place && place.length <= 60 ? place : undefined;
}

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
  const place = unambiguous(find(population));
  if (!place?.population) return undefined;
  return {
    answer: `About **${commas(place.population)}** people live in ${placeLabel(place)} (city population, GeoNames).`,
    context: `${placeLabel(place)}: population ${place.population} in the GeoNames city record (city proper; metro areas are larger).`,
    label: 'GeoNames population',
  };
}

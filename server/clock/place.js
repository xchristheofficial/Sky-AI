// Which place a clock question is about. A city answers for itself; a country answers
// with its capital, because a country has no single clock but a capital is one place.
// An exactly-named country wins over a fuzzily similar city ("Kenya" → not Kenda).
export const whereOf = (place, country) => (country
  ? `${place.name}, the capital of ${country}`
  : [place.name, place.region, place.country].filter(Boolean).join(', '));

// A country has no single clock, but its capital's is the one people mean — and the
// answer names the city, so it stays exactly true for a country with several zones.
// A country named outright wins over a fuzzily similar city ("Kenya" → not Kenda).
export function locate(name, findPlace, capitalOf) {
  const capital = capitalOf?.(name, true);
  if (capital) {
    const found = findPlace(capital.capital);
    const place = Array.isArray(found) ? found[0] : found;
    if (place?.tz) return { place, country: capital.country };
  }
  const found = findPlace(name);
  const place = Array.isArray(found) ? found[0] : found;
  if (place?.tz) return { place };
  const near = capitalOf?.(name);
  if (near) {
    const again = findPlace(near.capital);
    const city = Array.isArray(again) ? again[0] : again;
    if (city?.tz) return { place: city, country: near.country };
  }
  return {};
}

/**
 * @param {string} text   the user's message
 * @param {(name: string) => any} findPlace  returns the packed place record(s) for a name
 * @param {Date} now
 * @param {string} zone   the caller's IANA zone, used when no city is named
 * @param {(name: string) => any} [capitalOf]  returns { country, capital } for a country name
 */

// Great-circle distance. The only arithmetic in the place answers, and it comes from
// coordinates in the GeoNames records rather than from a model.
const EARTH_RADIUS_KM = 6371.0088;

/** Kilometres per mile, for the second figure in a distance answer. */
export const MILES_PER_KM = 0.621371192;

export function haversine(a, b) {
  const rad = value => (value * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

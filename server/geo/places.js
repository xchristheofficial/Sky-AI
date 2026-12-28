// Turning a name into one place. A name shared by several cities is only answered when
// one clearly dominates, the same 8x rule the "where is" answerer uses; otherwise the
// ambiguity is real and the model should ask.

/** How much bigger the best-known place must be than its namesake. */
const DOMINANCE = 8;

/** Where a place sits, for a reader: "Tokyo, Japan". */
export const placeLabel = place => [place.name, place.region, place.country].filter(Boolean).join(', ');

export function unambiguous(found) {
  if (!found) return undefined;
  if (!Array.isArray(found)) return found;
  const [top, next] = found;
  if (!top) return undefined;
  if (next && (top.population ?? 0) < (next.population ?? 0) * DOMINANCE) return undefined;
  return top;
}

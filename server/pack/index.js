// The one way the rest of the server reads the snapshot: `lookup(type, term)`.
import { allowance } from '../fuzzy.js';
import { normalize } from '../text/normalize.js';
import { seek, valueAt } from './bytes.js';
import { near } from './near.js';
import { packed } from './reader.js';

/**
 * The row(s) for a term, or undefined. With `exact`, a near miss is not accepted — which
 * is how a country name stops matching a town one slip away.
 */
export function lookup(type, term, exact = false) {
  if (!term || term.length > 100) return undefined;
  const data = packed(type, term);
  if (!data) return undefined;
  const key = Buffer.from(term);
  const hit = seek(data, key);
  if (hit.found) return valueAt(data, hit);
  // Accept one slip for a five-letter term, two for nine or more: "kenyaa" and
  // "mombassa" resolve, "teh" does not become "tea".
  const limit = exact ? 0 : allowance(term);
  if (!limit) return undefined;
  return near(data, key, term, limit)?.value;
}

/** The capital of a country, folded the way the place shard is keyed. */
export function capitalOf(term, exact = false) {
  // countries-list already carries the alternates people type — uk, usa, uae, holland,
  // britain, burma, swaziland — so the pack is the only list of names to keep current.
  const record = lookup('country', term, exact);
  if (!record?.capital) return undefined;
  const name = record.name ?? term;
  // The answer reads "the capital of the United States"; a comma list does not, which
  // is why only this path adds the article.
  const article = /^(?:United|Netherlands|Philippines|Bahamas|Gambia|Maldives|Comoros|Seychelles|Solomon Islands|Central African|Dominican|Democratic|Ivory Coast|Congo)/.test(name);
  return { country: article ? `the ${name}` : name, capital: normalize(record.capital) };
}

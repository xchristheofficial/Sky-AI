// The two place questions: how far apart two places are, and how many people live in one.
// The unit a question names is the unit answered first.

import { normalize } from '../text/normalize.js';

const UNIT = '(miles|mi|kilometers|kilometres|km)';
const miles = pattern => /miles?|mi/.test(pattern ?? '');

// The same folding the pack was built with: without it, "Ðà Lạt" stays accent-bearing and
// the place cannot be found by the key its row is filed under.
export const tidy = text => normalize(String(text ?? ''));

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
  return undefined;
}

export function parsePopulation(text) {
  const t = tidy(text);
  const match = t.match(/^(?:what(?: s| is)? )?(?:the )?population (?:of|in) (.+)$/)
    ?? t.match(/^how many people (?:live|are there) in (.+)$/)
    ?? t.match(/^how (?:big|large) is (.+)$/);
  const place = match?.[1]?.trim();
  return place && place.length <= 60 ? place : undefined;
}

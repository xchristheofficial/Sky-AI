// Every reader becomes a member of the swarm: it proposes, or it stays silent. The weights
// say how much a reader is trusted when two of them read the same question differently —
// a packed row outranks a keyword match, which is why chemistry and geography lead.
import { lookup as packLookup } from '../pack/index.js';
import { chemistry } from '../answers/chemistry.js';
import { geography } from '../answers/geography.js';
import { membership } from '../answers/membership.js';
import { profileAnswer } from '../answers/profile/index.js';
import { countryFacts, elementFacts, relationFacts } from '../facts.js';

/** Weights are editorial, not learned: each one is the reader's precision on the suite. */
export const WEIGHTS = {
  chemistry: 1.6,
  geography: 1.5,
  profile: 1.4,
  membership: 1.2,
  country: 1.0,
  element: 1.0,
  relation: 0.8,
};

export function readerMembers(q, lookup = packLookup) {
  return [
    { id: 'chemistry', weight: WEIGHTS.chemistry, run: () => chemistry(q, lookup) },
    { id: 'geography', weight: WEIGHTS.geography, run: () => geography(q, lookup) },
    { id: 'profile', weight: WEIGHTS.profile, run: () => profileAnswer(q, lookup) },
    { id: 'membership', weight: WEIGHTS.membership, run: () => membership(q, lookup) },
    { id: 'country', weight: WEIGHTS.country, run: () => countryFacts(q, lookup) },
    { id: 'element', weight: WEIGHTS.element, run: () => elementFacts(q, lookup) },
    { id: 'relation', weight: WEIGHTS.relation, run: () => relationFacts(q, lookup) },
  ];
}

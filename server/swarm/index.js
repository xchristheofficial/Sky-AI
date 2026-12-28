// The swarm: ask every reader the same question at once, count the weight behind each
// answer, and answer only when enough of it agrees. The point is not speed — it is that no
// reader can answer alone and no reader can be first by accident.
import { arbitrate } from './arbiter.js';
import { settle } from './dispatch.js';
import { explain } from './trace.js';
import { readerMembers } from './members.js';
import { tally } from './vote.js';

export { arbitrate } from './arbiter.js';
export { settle } from './dispatch.js';
export { tally, sameClaim } from './vote.js';
export { explain } from './trace.js';
export { readerMembers, WEIGHTS } from './members.js';
export { describe, disambiguate } from './places.js';
export { explode } from './parts.js';

/**
 * Run the readers as a swarm.
 * @param {string} question a cleaned question
 * @returns {Promise<{ kind: string, answer?: string, reason: string, proposals: object[], trace: string }>}
 */
export async function swarm(question, { members, lookup, rules, concurrency = 7, timeout = 1500 } = {}) {
  const list = members ?? readerMembers(question, lookup);
  const settled = await settle(list, { concurrency, timeout });
  const ranked = tally(settled.proposals);
  const decision = arbitrate(ranked, rules);
  return { ...decision, proposals: settled.proposals, failures: settled.failures, trace: explain(settled, decision, settled.ms) };
}

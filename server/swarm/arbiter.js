// The decision, in one place: answer, ask, or stay silent. Agreeing members are trusted in
// proportion to their weight; a split decision becomes a question rather than a guess.
/**
 * @param {Array} ranked  the result of tally()
 * @param {{ floor?: number, margin?: number }} rules
 * @returns {{ kind: 'answer'|'ask'|'silent', answer?: string, reason: string }}
 */
export function arbitrate(ranked, { floor = 0.6, margin = 2 } = {}) {
  if (!ranked.length) return { kind: 'silent', reason: 'no member answered' };
  const total = ranked.reduce((sum, group) => sum + group.weight, 0);
  const [first, second] = ranked;
  const share = first.weight / total;
  if (share >= floor && (!second || first.weight >= second.weight * margin)) {
    return { kind: 'answer', answer: first.answer, reason: `${Math.round(share * 100)}% of the weight agrees`, group: first };
  }
  if (second && share >= floor * 0.6) {
    return { kind: 'ask', reason: `${Math.round(share * 100)}% of the weight agrees, which is not enough`, options: ranked.slice(0, 3) };
  }
  return { kind: 'silent', reason: 'no member has the weight to answer' };
}

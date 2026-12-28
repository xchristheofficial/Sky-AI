// Who agrees with whom. Answers are compared after the markup is taken off, so **Nairobi**
// and Nairobi are the same claim; weights, not counts, decide the winner, because a
// reader that repairs intents is worth less than one that reads a packed row.
export const sameClaim = answer => String(answer).replaceAll('**', '').replace(/\s+/g, ' ').replace(/[.\s]+$/, '').toLowerCase();

export function tally(proposals) {
  const groups = new Map();
  for (const proposal of proposals) {
    const key = sameClaim(proposal.answer);
    const group = groups.get(key) ?? { claim: key, answer: proposal.answer, weight: 0, members: [], label: proposal.label, link: proposal.link };
    group.weight += proposal.weight ?? 1;
    group.members.push(proposal.id);
    // The version with its markup is the one shown, so keep the first of those.
    if (!group.answer.includes('**') && String(proposal.answer).includes('**')) group.answer = proposal.answer;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.weight - a.weight || b.members.length - a.members.length || a.claim.localeCompare(b.claim));
}

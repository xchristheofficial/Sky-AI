// What the swarm did, in a shape a person can read: used by the CLI, and by the tests that
// pin the arbitration rather than the wording of an answer.
export function explain({ proposals, failures }, decision, ms) {
  const lines = [`${proposals.length} answered${failures.length ? `, ${failures.length} stayed silent (${failures.map(f => `${f.id}: ${f.reason}`).join(', ')})` : ''} in ${ms} ms`];
  for (const proposal of proposals) lines.push(`  ${proposal.id.padEnd(12)} ${String(proposal.answer).slice(0, 96)}`);
  lines.push(`→ ${decision.kind}${decision.reason ? `: ${decision.reason}` : ''}`);
  return lines.join('\n');
}

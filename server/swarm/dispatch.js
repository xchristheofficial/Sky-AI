// Fan-out with a bound: every member runs, none of them can take the others down, and a
// member that is slow is abandoned rather than waited for. This is the only place that
// knows about concurrency, so the members stay synchronous and testable.
/**
 * @param {Array<{ id: string, run: () => any }>} members
 * @returns {Promise<{ proposals: object[], failures: object[], ms: number }>}
 */
export async function settle(members, { concurrency = 4, timeout = 2000 } = {}) {
  const started = Date.now();
  const proposals = [];
  const failures = [];
  let next = 0;

  const worker = async () => {
    while (next < members.length) {
      const member = members[next++];
      const at = Date.now();
      try {
        const result = await Promise.race([
          Promise.resolve().then(() => member.run()),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeout)),
        ]);
        if (result != null) proposals.push({ id: member.id, weight: member.weight ?? 1, answer: result.answer ?? result, label: result.label, link: result.link, ms: Date.now() - at });
        else failures.push({ id: member.id, reason: 'nothing' });
      } catch (error) {
        failures.push({ id: member.id, reason: error?.message ?? 'failed' });
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, members.length) }, worker));
  return { proposals, failures, ms: Date.now() - started };
}

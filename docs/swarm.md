# The swarm

Two readers can answer the same question, and the first one in the list is not always right.
The swarm asks all of them at once, counts the weight behind each answer, and answers only
when enough of it agrees.

```bash
npm run swarm -- "what countries border kenya"
```

```
1 answered, 6 stayed silent (chemistry: nothing, geography: nothing, membership: nothing,
country: nothing, element: nothing, relation: nothing) in 22 ms
  profile      Kenya borders **Ethiopia, Somalia, South Sudan, Tanzania, and Uganda**.
→ answer: 100% of the weight agrees

Kenya borders **Ethiopia, Somalia, South Sudan, Tanzania, and Uganda**.
```

That trace is the debugging tool: when an answer looks wrong, it says whether another
reader disagreed, which readers were silent, and what the arbitration was.

## The four parts

| file | job |
| --- | --- |
| `server/swarm/dispatch.js` | run every member, bounded concurrency, a deadline, failures isolated |
| `server/swarm/vote.js` | group answers that are the same claim, sum their weight |
| `server/swarm/arbiter.js` | answer, ask, or stay silent, from the weight behind each claim |
| `server/swarm/trace.js` | the human-readable record |

`server/swarm/members.js` makes a member out of each reader, with an **editorial weight**:
chemistry 1.6, geography 1.5, profile 1.4, membership 1.2, country/element 1.0, relation 0.8.
The weights are a statement about precision on the suite, not a learned parameter.

## The rules

- **Answer** when the leader holds at least 60% of the weight *and* twice the runner-up's.
- **Ask** when the leader is under that but still a real plurality — a split decision becomes
  a question rather than a guess.
- **Stay silent** when nobody leads, which is the same answer as "no reader knows".

## Where it is used

**Several places are called Springfield.** The candidate list used to name regions; the swarm
gives each candidate the facts that tell it apart, so the reply can be one word:

> Several places are called Springfield. Do you mean **Springfield, Missouri, United States**
> (166,810 people), **Springfield, Massachusetts, United States** (154,341 people),
> **Springfield, Illinois, United States** (116,565 people), or another location?

**Capital, currency and area of Kenya.** `server/swarm/parts.js` explodes a question into as
many facts as it names (two to four), the parts are answered in parallel, and the answer is
joined only when every part answers. A list of five or more fields is a list, not a question,
and is left alone.

**Everything else** goes through the ordered readers, unchanged: the swarm is a second
opinion, not a replacement, and it runs in the same few milliseconds because every member is
already in memory.

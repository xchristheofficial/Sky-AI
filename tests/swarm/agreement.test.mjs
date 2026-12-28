// The swarm is a second opinion, so it must never contradict the first one: whatever the
// ordered readers answer, the fan-out either agrees or says nothing at all. Run over the
// whole scoreboard, this is also a check that no reader has grown a shape it should not have
// ("capital of Kenya" answered with an area, say).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanQuestion } from '../../server/text/question.js';
import { sameClaim } from '../../server/swarm/vote.js';
import { swarm } from '../../server/swarm/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const hasPack = existsSync(join(root, 'server', 'knowledge', 'countries.gz'));

const { cases } = await import('../../scripts/eval-cases.mjs');
const { knowledgeFor } = await import('../../server/knowledge.js');

test('the swarm never contradicts the ordered readers on any scored question', { skip: !hasPack && 'no pack built' }, async () => {
  const contradictions = [];
  for (const item of cases) {
    const ordered = await knowledgeFor(null, [{ role: 'user', text: item.q }], new Date('2026-01-01T00:00:00Z'), 'UTC').catch(() => undefined);
    const fanned = await swarm(cleanQuestion(item.q));
    if (fanned.kind !== 'answer' || !ordered?.answer) continue;
    if (!sameClaim(fanned.answer).includes(sameClaim(ordered.answer)) && !sameClaim(ordered.answer).includes(sameClaim(fanned.answer))) {
      contradictions.push({ q: item.q, ordered: ordered.answer, fanned: fanned.answer });
    }
  }
  assert.deepEqual(contradictions, []);
});

test('the swarm stays silent exactly where no reader speaks', { skip: !hasPack && 'no pack built' }, async () => {
  const silent = [];
  for (const item of cases.filter(entry => entry.silent)) {
    const fanned = await swarm(cleanQuestion(item.q));
    if (fanned.kind === 'answer') silent.push({ q: item.q, fanned: fanned.answer });
  }
  assert.deepEqual(silent, [], 'a question meant for the model was answered by a reader');
});

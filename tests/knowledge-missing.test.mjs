// A checkout that has never run `npm run build:knowledge` has no reference pack.
// Chat must still work, so the lookup has to stay silent instead of throwing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let workspace;

before(() => {
  workspace = mkdtempSync(join(tmpdir(), 'sky-empty-'));
  process.chdir(workspace);
});

after(() => {
  process.chdir(here);
  rmSync(workspace, { recursive: true, force: true });
});

const chain = { select: () => chain, order: () => chain, limit: () => chain, abortSignal: async () => ({ data: [], error: null }) };

test('answers nothing, and throws nothing, without a reference pack', async () => {
  const { knowledgeFor } = await import(pathToFileURL(join(here, '..', 'server', 'knowledge.js')).href);
  const reply = await knowledgeFor({ from: () => chain }, [{ role: 'user', text: 'What is the capital of Kenya?' }]);
  assert.equal(reply, undefined);
});

// A new kind of row is registered in three places: the builder that writes it, the loader
// that reads it, and the fixture helper the tests use. Forgetting one fails at runtime
// with an ENOENT for a shard that was never written — which has happened. These tests
// compare the three tables, so the next kind of row is either registered everywhere or
// the suite says so before the deployment does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const SHARD = /^(?:export )?const SHARD = \{([^}]*)\};/m;
const SPLIT = /^(?:export )?const SPLIT = new Set\(\[([^\]]*)\]\);/m;

/** Reads the `SHARD` and `SPLIT` constants out of a module that runs on import. */
function tables(file) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const shard = source.match(SHARD);
  const split = source.match(SPLIT);
  assert.ok(shard, `${file} has no SHARD table`);
  assert.ok(split, `${file} has no SPLIT set`);
  const map = Object.fromEntries([...shard[1].matchAll(/(\w+):\s*'([^']+)'/g)].map(([, kind, group]) => [kind, group]));
  return { map, split: new Set([...split[1].matchAll(/'([^']+)'/g)].map(([, kind]) => kind)) };
}

const builder = tables('../scripts/build-knowledge.mjs');
const loader = tables('../server/pack/reader.js');
const fixture = tables('./fixture-pack.mjs');

const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

test('the builder, the loader and the fixture helper agree on every shard', () => {
  assert.deepEqual(Object.keys(loader.map).sort(), Object.keys(builder.map).sort(), 'row kinds');
  assert.deepEqual(Object.keys(fixture.map).sort(), Object.keys(builder.map).sort(), 'row kinds');
  assert.ok(same(loader.map, builder.map), 'shard names match between builder and loader');
  assert.ok(same(fixture.map, builder.map), 'shard names match between builder and fixture');
});

test('the letter-split kinds agree too', () => {
  assert.deepEqual([...loader.split].sort(), [...builder.split].sort());
  assert.deepEqual([...fixture.split].sort(), [...builder.split].sort());
  // A split kind needs a shard to live in, and that shard is a directory of letters.
  for (const kind of builder.split) assert.ok(builder.map[kind], `${kind} has no shard`);
});

test('every kind the answerers look up is a shard the builder writes', () => {
  // Every reader in the server tree, wherever it now lives.
  const source = readdirSync(new URL('../server/', import.meta.url), { recursive: true })
    .filter(file => String(file).endsWith('.js'))
    .map(file => readFileSync(new URL(`../server/${file}`, import.meta.url), 'utf8'))
    .join('\n');
  const kinds = new Set([...source.matchAll(/lookup\('(\w+)'/g)].map(([, kind]) => kind));
  assert.ok(kinds.size >= 5, 'the readers are found');
  for (const kind of kinds) assert.ok(builder.map[kind], `lookup('${kind}') has no shard in the builder`);
});

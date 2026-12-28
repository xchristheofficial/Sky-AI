// What the pack looks like from the outside: is it there, how big is it, and how many rows of
// each kind. Used by /api/health, so a deployment can be checked without asking a question.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = () => join(process.cwd(), 'server', 'knowledge');
const SHARDS = {
  words: 'word', relations: 'relation', places: 'place', countries: 'country', elements: 'element',
  currency: 'currency', language: 'language', rankings: 'ranking',
  airports: 'airport', states: 'state', timezones: 'timezone', spelling: 'spell',
};

let cached;
let cachedAt = 0;

/** @returns {{ built: boolean, shards: number, bytes: number, kinds: Record<string, number> }} */
export function packStatus({ refresh = false, now = Date.now() } = {}) {
  // The pack cannot change under a running function, so the walk happens once.
  if (!refresh && cached && now - cachedAt < 60000) return cached;
  let shards = 0;
  let bytes = 0;
  const kinds = Object.fromEntries(Object.values(SHARDS).map(kind => [kind, 0]));
  const walk = (directory, group) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(path, entry.name);
        continue;
      }
      shards++;
      bytes += statSync(path).size;
      // A letter shard is one row of its directory's kind: words/a.gz is a shard of "word".
      const kind = SHARDS[group] ?? SHARDS[entry.name.replace(/\.gz$/, '')];
      if (kind) kinds[kind]++;
    }
  };
  try {
    walk(ROOT(), '');
  } catch {
    // No pack in this checkout: a fact about the deployment, not an error.
    cached = { built: false, shards: 0, bytes: 0, kinds };
    cachedAt = now;
    return cached;
  }
  cached = { built: shards > 0, shards, bytes, kinds };
  cachedAt = now;
  return cached;
}

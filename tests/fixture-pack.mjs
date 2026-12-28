// Writes a reference pack in the layout `npm run build:knowledge` produces, so the
// tests exercise the same sharded lookup the deployment does.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const SHARD = {
  word: 'words', relation: 'relations', place: 'places', country: 'countries', ranking: 'rankings',
  element: 'elements', currency: 'currency', language: 'language',
  airport: 'airports', state: 'states', timezone: 'timezones', spell: 'spelling',
};
const SPLIT = new Set(['word', 'relation', 'place', 'airport', 'spell']);

export function writePack(workspace, rows) {
  const shards = new Map();
  for (const [key, value] of rows) {
    const at = key.indexOf(':');
    const type = key.slice(0, at);
    const term = key.slice(at + 1);
    const group = SHARD[type];
    if (!group) throw new Error(`Unknown row type: ${key}`);
    const path = SPLIT.has(type)
      ? join(group, (/^[a-z0-9]/.test(term) ? term[0] : '_') + '.gz')
      : group + '.gz';
    const list = shards.get(path) ?? [];
    list.push([term, value]);
    shards.set(path, list);
  }
  for (const [path, list] of shards) {
    list.sort((a, b) => Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0])));
    const file = join(workspace, 'server', 'knowledge', path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, gzipSync(Buffer.from(list.map(([term, value]) => `${term}\t${JSON.stringify(value)}\n`).join(''))));
  }
  return shards;
}

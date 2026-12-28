// Reading the packed snapshot. Every row kind lives in its own shard, and the big kinds
// are split again by the first letter of the term, so a question inflates the few hundred
// kilobytes it needs rather than all of it.
//
// Layout: `term<TAB>json` rows, sorted by the UTF-8 bytes of the term. Nothing is parsed
// until a row is actually used — see `bytes.js` for the binary search.
//
// Sources, versions, transformations and licences: public/knowledge-credits.txt.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

/** Row kind → shard name under server/knowledge/. */
export const SHARD = {
  word: 'words',
  relation: 'relations',
  place: 'places',
  country: 'countries',
  ranking: 'rankings',
  element: 'elements',
  currency: 'currency',
  language: 'language',
  airport: 'airports',
  state: 'states',
  timezone: 'timezones',
  spell: 'spelling',
};

/** Kinds big enough to be split into one file per leading character. */
export const SPLIT = new Set(['word', 'relation', 'place', 'airport', 'spell']);

const shards = new Map();
let warned = false;

const bucket = term => (/^[a-z0-9]/.test(term) ? term[0] : '_');

/** Path of the shard that holds this kind of row for this term. */
export const shardFor = (type, term) => join(
  'server', 'knowledge',
  ...(SPLIT.has(type) ? [SHARD[type], bucket(term) + '.gz'] : [SHARD[type] + '.gz']),
);

// Built by `npm run build:knowledge`; absent in a bare checkout. A missing pack
// must degrade to "no reference notes", never to a thrown error on every request.
// A shard that is simply empty (no city starts with that letter) is not a warning.
export function packed(type, term) {
  const group = SHARD[type];
  if (!group) return undefined;
  const path = shardFor(type, term);
  if (shards.has(path)) return shards.get(path) ?? undefined;
  try {
    const data = gunzipSync(readFileSync(join(process.cwd(), path)));
    shards.set(path, data);
    return data;
  } catch {
    shards.set(path, null);
    if (!warned) {
      warned = true;
      console.warn('Sky reference pack not found. Run `npm run build:knowledge` to answer factual questions locally.');
    }
    return undefined;
  }
}

/** Forget every inflated shard. Only the tests need this. */
export const forgetShards = () => shards.clear();

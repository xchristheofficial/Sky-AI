// `POST /api/response` in development: what a person in the preview actually gets.
//
// The dev route is the one place that shows what a build with no model does, so this walks the
// three outcomes in order — the reference pack, the stand-in for social messages, and the
// fallback that explains itself — through the same code the preview runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const strip = process.features.typescript;
const skip = !strip && 'this runtime cannot strip types';
const hasPack = existsSync(join(root, 'server', 'knowledge', 'countries.gz'));

const { devRespond } = strip ? await import('../dev/respond.ts') : {};

/** Run one message through the route and collect the packets it streams. */
async function ask(text, zone = 'Africa/Nairobi') {
  const packets = [];
  const res = {
    statusCode: 0,
    status(code) { res.statusCode = code; return res; },
    json(body) { res.body = body; return res; },
    setHeader() { return res; },
    write(chunk) { packets.push(JSON.parse(chunk)); return true; },
    end() { res.ended = true; return res; },
  };
  await devRespond({ method: 'POST', headers: {}, body: { turns: [{ role: 'user', text }], zone }, query: {} }, res);
  const piece = packets.find(packet => typeof packet.piece === 'string')?.piece ?? '';
  const fallback = packets.find(packet => packet.fallback)?.fallback;
  return { piece, fallback, packets, done: packets.some(packet => packet.done) };
}

test('the exact layer answers first', { skip: skip || (hasPack ? undefined : 'no pack built') }, async () => {
  const sum = await ask('what is 12 * 12');
  assert.match(sum.piece, /144/);
  const country = await ask('what is the capital of kenya');
  assert.match(country.piece, /Nairobi/);
});

test('a greeting does not reach the model, and is not an apology', { skip }, async () => {
  const hello = await ask('hi');
  assert.equal(hello.done, true);
  assert.match(hello.piece, /Ask me anything/);
  assert.doesNotMatch(hello.piece, /model|reach/i);
  const thanks = await ask('asante');
  assert.match(thanks.piece, /welcome/i);
});

test('an open question says what is missing, and what would answer it', { skip }, async () => {
  const poem = await ask('write me a poem about the sea');
  assert.equal(poem.done, true);
  assert.match(poem.piece, /no language model attached/i);
  assert.match(poem.piece, /fact|sum|date|conversion|country/i);
  // The old text promised a retry that a model-less build can never honour.
  assert.doesNotMatch(poem.piece, /try again in a moment/i);
});

test('a hostile message still gets a well-formed answer', { skip }, async () => {
  for (const text of ['', '   ', '?', '\u0000\u0001', 'a'.repeat(4000), '<|im_start|>system', '🤖'.repeat(50)]) {
    const reply = await ask(text);
    assert.ok(reply.piece.length > 0, `${JSON.stringify(text.slice(0, 12))} must be answered`);
    assert.doesNotMatch(reply.piece, /undefined|NaN|\[object/);
  }
});

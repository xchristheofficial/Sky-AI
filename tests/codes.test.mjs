import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hasPack = existsSync(join(root, 'server', 'knowledge', 'countries.gz'));
const skip = !hasPack && 'no pack built';

const { knowledgeFor } = await import('../server/knowledge.js');
const now = new Date('2026-06-15T12:00:00Z');
const ask = q => knowledgeFor(null, [{ role: 'user', text: q }], now, 'UTC');

test('a country code is the ISO code, never the internet domain', { skip }, async () => {
  // This used to answer ".ke": the domain shape claimed "country code" first.
  const reply = await ask('What is the country code for Kenya?');
  assert.match(reply.answer, /\*\*KE\*\*/);
  assert.match(reply.answer, /ISO 3166-1 alpha-2/);
  assert.match(reply.answer, /KEN/);
  assert.doesNotMatch(reply.answer, /\.ke\b/);
});

test('the ISO code question works without the word "country"', { skip }, async () => {
  assert.match((await ask('What is the ISO code for Japan?')).answer, /\*\*JP\*\*.*\*\*JPN\*\*/);
});

test('the phrasings a person actually uses', { skip }, async () => {
  const expected = [
    ['what is the code for kenya', /Kenya is \*\*KE\*\*/],
    ['which country code does japan use', /Japan is \*\*JP\*\*/],
    ['the country code of brazil', /Brazil is \*\*BR\*\*/],
    ['what is the calling code for kenya', /\+254/],
  ];
  for (const [q, pattern] of expected) {
    const reply = await ask(q);
    assert.ok(reply?.answer, `silent on ${q}`);
    assert.match(reply.answer, pattern, `${q} → ${reply.answer}`);
  }
});

test('language codes come from ISO 639', { skip }, async () => {
  const swahili = await ask('What is the language code for Swahili?');
  assert.match(swahili.answer, /\*\*swh\*\* in ISO 639-3/);
  const french = await ask('What is the ISO code for French?');
  assert.match(french.answer, /\*\*fra\*\*.*\*\*fr\*\* in ISO 639-1/);
  // Without the word "language", "the code for Swahili" is still not a country.
  assert.match((await ask('what is the code for swahili')).answer, /\*\*swh\*\*/);
});

test('a code the pack does not hold stays silent', { skip }, async () => {
  assert.equal(await ask('What is the language code for Klingon?'), undefined);
  assert.equal(await ask('What is the country code for Narnia?'), undefined);
});

test('the codes answer carries the standard, so it can be checked', { skip }, async () => {
  const reply = await ask('What is the country code for Kenya?');
  assert.equal(reply.label, 'ISO codes');
  assert.match(reply.link, /iso\.org/);
});

// The documentation index links to every page, and every page exists. Cheap, and it is
// the kind of link that rots silently.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs');

test('every page is listed in the index', () => {
  const index = readFileSync(join(docs, 'README.md'), 'utf8');
  const pages = readdirSync(docs).filter(file => file.endsWith('.md') && file !== 'README.md');
  assert.ok(pages.length >= 10, 'the docs have pages');
  for (const page of pages) assert.ok(index.includes(`(${page})`), `${page} is linked from docs/README.md`);
});

test('every link in the index points at a page that exists', () => {
  const index = readFileSync(join(docs, 'README.md'), 'utf8');
  for (const [, target] of index.matchAll(/\]\(([^)]+\.md)\)/g)) {
    assert.ok(existsSync(join(docs, target)), `docs/${target} exists`);
  }
});

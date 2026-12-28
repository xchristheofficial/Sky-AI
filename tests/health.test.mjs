// /api/health must tell the truth about the pack, because it exists to catch a deployment
// that shipped without one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packStatus } from '../server/pack/health.js';
import handler from '../api/health.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const built = existsSync(join(root, 'server', 'knowledge', 'countries.gz'));

const reply = () => {
  const out = { status: undefined, body: undefined, headers: {} };
  const res = {
    status(code) { out.status = code; return res; },
    json(body) { out.body = body; return res; },
    setHeader(name, value) { out.headers[name] = value; },
    end() { return res; },
  };
  return { out, res };
};

test('the status reports the pack that is there', { skip: !built && 'no pack built' }, () => {
  const status = packStatus({ refresh: true });
  assert.equal(status.built, true);
  assert.ok(status.shards > 100, `${status.shards} shards`);
  assert.ok(status.bytes > 1000000, `${status.bytes} bytes`);
  for (const kind of ['word', 'place', 'country', 'element', 'ranking']) assert.ok(status.kinds[kind] > 0, kind);
});

test('the route answers GET with counts and nothing else', { skip: !built && 'no pack built' }, () => {
  const { out, res } = reply();
  handler({ method: 'GET' }, res);
  assert.equal(out.status, 200);
  assert.equal(out.body.ok, true);
  assert.equal(out.body.pack.built, true);
  assert.ok(out.body.pack.megabytes > 1);
  assert.equal(out.headers['Cache-Control'], 'no-store');
  // Nothing here can leak a question, a row or a conversation.
  assert.deepEqual(Object.keys(out.body).sort(), ['ok', 'pack', 'readers']);
});

test('other methods are refused', () => {
  const post = reply();
  handler({ method: 'POST' }, post.res);
  assert.equal(post.out.status, 405);
  const options = reply();
  handler({ method: 'OPTIONS' }, options.res);
  assert.equal(options.out.status, 204);
});

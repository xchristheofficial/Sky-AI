// The chat handler itself: it must load without a model, refuse what it cannot serve, and
// never leave a request without a body.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// The handler imports the database client at module load, which wants a URL. Nothing here
// talks to it: the paths under test all return before the first query.
process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'test-key';

const { default: handler } = await import('../api/response.js');

function response() {
  const out = { statusCode: 200, body: undefined, chunks: [], headers: {}, written: false, ended: false };
  const res = {
    get headersSent() { return out.written; },
    get writableEnded() { return out.ended; },
    setHeader(name, value) { out.headers[name.toLowerCase()] = value; },
    status(code) { out.statusCode = code; return res; },
    json(body) { out.body = body; out.written = true; out.ended = true; return res; },
    write(chunk) { out.written = true; out.chunks.push(chunk); return true; },
    once() { return res; },
    on() { return res; },
    end() { out.ended = true; return res; },
  };
  return { out, res };
}

const post = body => ({ method: 'POST', body, headers: {}, url: '/api/response' });

test('OPTIONS is answered and cached or not, as configured', async () => {
  const { out, res } = response();
  await handler({ method: 'OPTIONS', headers: {} }, res);
  assert.equal(out.statusCode, 204);
  assert.equal(out.headers['access-control-allow-origin'], '*');
});

test('a non-POST method says so, with a body', async () => {
  const { out, res } = response();
  await handler({ method: 'GET', headers: {}, query: {} }, res);
  assert.equal(out.statusCode, 405);
  assert.deepEqual(out.body, { error: 'Method not allowed' });
});

test('a malformed conversation is refused, never half-answered', async () => {
  for (const body of [{}, { turns: [] }, { turns: [{ role: 'user', text: 'hi' }] }, { turns: [{ role: 'user', text: 1 }] }, { turns: 'no' }]) {
    const { out, res } = response();
    await handler(post(body), res);
    assert.equal(out.statusCode, 400, JSON.stringify(body));
    assert.equal(out.body.error, 'Invalid message');
  }
});

test('the response is never cached', async () => {
  const { out, res } = response();
  await handler(post({}), res);
  assert.match(out.headers['cache-control'], /no-store/);
});

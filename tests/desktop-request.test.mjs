// The desktop window cannot issue CORS preflights, so it posts a JSON envelope
// as text/plain. Every route funnels through clientRequest, which means this is
// the boundary that decides what a request is allowed to look like.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientRequest } from '../server/desktop-request.js';

const reply = () => {
  const res = {
    statusCode: 0,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  return res;
};

test('reads a browser request from the header and body', () => {
  const res = reply();
  const result = clientRequest(
    { method: 'POST', headers: { authorization: 'Bearer abc-123' }, body: { prompt: 'hi' }, query: {} },
    res,
  );
  assert.deepEqual(result, { method: 'POST', workspace: 'abc-123', body: { prompt: 'hi' } });
  assert.equal(res.statusCode, 0);
});

test('reads a desktop request from the text/plain envelope', () => {
  const res = reply();
  const result = clientRequest(
    {
      method: 'POST',
      headers: { 'content-type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ method: 'PUT', workspace: 'cap-456', body: { theme: 'dark' } }),
      query: { desktop: '1' },
    },
    res,
  );
  assert.deepEqual(result, { method: 'PUT', workspace: 'cap-456', body: { theme: 'dark' } });
});

test('accepts an envelope without a body', () => {
  const res = reply();
  const result = clientRequest(
    { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ method: 'GET' }), query: { desktop: '1' } },
    res,
  );
  assert.deepEqual(result, { method: 'GET', workspace: '', body: undefined });
});

test('rejects a desktop envelope that is not text/plain', () => {
  const res = reply();
  const result = clientRequest(
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: {}, query: { desktop: '1' } },
    res,
  );
  assert.equal(result, null);
  assert.equal(res.statusCode, 400);
});

test('rejects envelopes carrying a method or body it cannot trust', () => {
  for (const envelope of [
    { method: 'OPTIONS', workspace: 'a' },
    { method: 'POST', workspace: 42 },
    { method: 'POST', workspace: 'a', body: [1, 2] },
    { method: 'POST', workspace: 'a', body: 'text' },
  ]) {
    const res = reply();
    const result = clientRequest(
      { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(envelope), query: { desktop: '1' } },
      res,
    );
    assert.equal(result, null, `${JSON.stringify(envelope)} must be refused`);
    assert.equal(res.statusCode, 400);
  }
});

test('rejects unparseable desktop payloads', () => {
  const res = reply();
  const result = clientRequest(
    { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{not json', query: { desktop: '1' } },
    res,
  );
  assert.equal(result, null);
  assert.equal(res.statusCode, 400);
});

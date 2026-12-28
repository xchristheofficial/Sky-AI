// The dev stand-in for Supabase: if this drifts from api/, the preview breaks in a way no
// production test would catch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The dev backend is TypeScript, and it is loaded the way `npm run dev` loads it: through
// Node's type stripping. A runtime without it cannot run this file, and says so.
const strip = process.features.typescript;
const skip = !strip && 'this runtime cannot strip types';

const store = join(mkdtempSync(join(tmpdir(), 'sky-dev-')), 'workspace.json');
process.env.SKY_DEV_WORKSPACE = store;
const { devWorkspace, DEV_ROUTES } = strip ? await import('../dev/workspace.ts') : {};

function exchange(name, method, { body, workspace, transport = 'bearer' } = {}) {
  const out = { status: undefined, body: undefined, ended: false, headers: {} };
  const res = {
    status(code) { out.status = code; return res; },
    json(value) { out.body = value; return res; },
    setHeader(key, value) { out.headers[key] = value; },
    end() { out.ended = true; return res; },
  };
  // `transport: 'header'` is the non-credential header a stripping proxy leaves behind.
  const headers = !workspace ? {} : transport === 'header' ? { 'x-sky-workspace': workspace } : { authorization: `Bearer ${workspace}` };
  const req = { method, headers, body, query: {} };
  return devWorkspace(name, req, res).then(() => out);
}

const uuid = () => crypto.randomUUID();

test('the app can open a workspace and read it back', { skip }, async () => {
  const created = await exchange('workspace', 'POST', { body: {} });
  assert.equal(created.status, 201);
  assert.match(created.body.id, /^[0-9a-f-]{36}$/);

  const read = await exchange('workspace', 'GET', { workspace: created.body.id });
  assert.equal(read.status, 200);
  assert.equal(read.body.name, 'Guest user');
  assert.equal(read.body.mode, 'auto');

  const updated = await exchange('workspace', 'PUT', { workspace: created.body.id, body: { name: 'Chris', theme: 'dark' } });
  assert.equal(updated.body.name, 'Chris');
  assert.equal(updated.body.theme, 'dark');
});

test('a chat round-trips, and is on disk afterwards', { skip }, async () => {
  const { body: { id } } = await exchange('workspace', 'POST', { body: {} });
  const chat = uuid();
  const saved = await exchange('chats', 'POST', {
    workspace: id,
    body: { id: chat, title: 'Hello', messages: [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'Hello!' }] },
  });
  assert.equal(saved.status, 201);
  const list = await exchange('chats', 'GET', { workspace: id });
  assert.equal(list.body.length, 1);
  assert.equal(list.body[0].title, 'Hello');
  const disk = JSON.parse(readFileSync(store, 'utf8'));
  assert.equal(disk.chats[id][chat].messages.length, 2);
  const removed = await exchange('chats', 'DELETE', { workspace: id, body: { id: chat } });
  assert.equal(removed.body.ok, true);
  assert.deepEqual((await exchange('chats', 'GET', { workspace: id })).body, []);
});

test('it refuses what api/ refuses', { skip }, async () => {
  assert.equal((await exchange('workspace', 'GET', {})).status, 401);
  assert.equal((await exchange('chats', 'POST', { workspace: uuid(), body: { id: 'nope', title: 'x', messages: [] } })).status, 400);
  assert.equal((await exchange('chats', 'POST', { workspace: 'not-a-uuid', body: {} })).status, 401);
});

test('a proxy that strips the bearer still opens the workspace', { skip }, async () => {
  const made = await exchange('workspace', 'POST', {});
  const read = await exchange('workspace', 'GET', { workspace: made.body.id, transport: 'header' });
  assert.equal(read.status, 200);
  assert.equal(read.body.id, made.body.id);
});

test('the desktop envelope reaches the route when no header survives', { skip }, async () => {
  const made = await exchange('workspace', 'POST', {});
  const id = made.body.id;
  const envelope = JSON.stringify({ method: 'GET', workspace: id, body: undefined });
  const out = { status: undefined, body: undefined, headers: {} };
  const res = {
    status(code) { out.status = code; return res; },
    json(value) { out.body = value; return res; },
    setHeader(key, value) { out.headers[key] = value; },
    end() { return res; },
  };
  // text/plain with no query flag and no headers at all, exactly as the fallback sends it.
  await devWorkspace('workspace', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: envelope, query: {} }, res);
  assert.equal(out.status, 200);
  assert.equal(out.body.id, id);
});

test('an id from a store that no longer exists is adopted, not refused', { skip }, async () => {
  // The browser keeps its id; the dev store is throwaway. Refusing would leave the preview
  // showing "Sky couldn't connect to your workspace" until localStorage was cleared by hand.
  const kept = uuid();
  const read = await exchange('workspace', 'GET', { workspace: kept });
  assert.equal(read.status, 200);
  assert.equal(read.body.id, kept);
  assert.deepEqual((await exchange('chats', 'GET', { workspace: kept })).body, []);
});

test('the composer has modes and the library has prompts', { skip }, async () => {
  const modes = await exchange('modes', 'GET');
  assert.ok(modes.body.some(mode => mode.key === 'auto'));
  assert.ok(modes.body.every(mode => mode.instruction && mode.tokens > 0));
  const prompts = await exchange('prompts', 'GET');
  assert.ok(prompts.body.length > 0);
  assert.ok(prompts.body.every(prompt => prompt.title && prompt.category && prompt.body));
  assert.deepEqual(DEV_ROUTES, ['workspace', 'chats', 'prompts', 'modes']);
});

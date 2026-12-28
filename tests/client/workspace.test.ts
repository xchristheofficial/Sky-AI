// Opening a workspace: a saved id that no longer exists must not brick the app.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const STORAGE = 'sky-guest-workspace';

/** Answer each request by method and path; anything unplanned fails loudly. */
function server(routes: Record<string, () => Response>) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(url)}`;
    calls.push(key);
    const route = routes[key];
    if (!route) throw new Error(`unplanned request: ${key}`);
    return route();
  }));
  return calls;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('opening a workspace', () => {
  it('creates one on a first visit and remembers it', async () => {
    const calls = server({
      'POST /api/workspace': () => json({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }, 201),
      'GET /api/workspace': () => json({ name: 'Guest user', theme: 'light', mode: 'auto', instructions: '' }),
    });
    const { openWorkspace } = await import('../../src/lib/api');
    const profile = await openWorkspace();
    expect(profile.name).toBe('Guest user');
    expect(localStorage.getItem(STORAGE)).toBe('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    expect(calls).toEqual(['POST /api/workspace', 'GET /api/workspace']);
  });

  it('forgets an id the server no longer has, instead of retrying it forever', async () => {
    localStorage.setItem(STORAGE, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    const calls = server({
      'GET /api/workspace': () => json({ error: 'Workspace not found' }, 404),
      'POST /api/workspace': () => json({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }, 201),
    });
    // The first GET is the stale id, the second is the fresh workspace.
    let call = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${String(url)}`;
      calls.push(key);
      if (key === 'GET /api/workspace' && call++ === 0) return json({ error: 'Workspace not found' }, 404);
      if (key === 'POST /api/workspace') return json({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }, 201);
      if (key === 'GET /api/workspace') return json({ name: 'Guest user', theme: 'dark', mode: 'auto', instructions: '' });
      throw new Error(`unplanned request: ${key}`);
    }));
    const { openWorkspace } = await import('../../src/lib/api');
    const profile = await openWorkspace();
    expect(profile.theme).toBe('dark');
    expect(localStorage.getItem(STORAGE)).toBe('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    expect(calls).toEqual(['GET /api/workspace', 'POST /api/workspace', 'GET /api/workspace']);
  });

  it('keeps the id when the failure is transient', async () => {
    localStorage.setItem(STORAGE, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd');
    server({ 'GET /api/workspace': () => json({ error: 'Unable to open your workspace' }, 500) });
    const { openWorkspace } = await import('../../src/lib/api');
    await expect(openWorkspace()).rejects.toThrow(/Unable to access your workspace/);
    // A 500 is not a dead id: the chats behind it are still there.
    expect(localStorage.getItem(STORAGE)).toBe('dddddddd-dddd-4ddd-8ddd-dddddddddddd');
  });
});

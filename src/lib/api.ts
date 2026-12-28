import type { Profile } from './types';
import { apiPath, desktop } from './desktop';

const storageKey = 'sky-guest-workspace';
let workspace = '';
try { workspace = localStorage.getItem(storageKey) || ''; } catch { /* ephemeral browser */ }
export const restoringDesktop = desktop && !!workspace;
let starting: Promise<Profile> | undefined;
// Set once the app knows a plain request loses its workspace on the way out.
let envelope = false;

const catalog = (name: string) => name === 'prompts' || name === 'modes' || name.startsWith('modes?');

/** A refused request, with the status kept: some refusals can be repaired, some cannot. */
export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const carried = (name: string) => name === 'workspace' || name === 'chats';

/**
 * The desktop transport, used here as a fallback: the method and the id travel in the body.
 *
 * A body is the one part of a request a proxy has to forward, so this is what is left when a
 * request arrives stripped of the headers that carry the workspace. `api/` and the dev server
 * already understand it, because the desktop window has always had to avoid headers it cannot
 * preflight.
 */
function envelopeRequest(name: string, method: string, payload?: unknown, signal?: AbortSignal) {
  return fetch(apiPath(name) + '?desktop=1', {
    method: 'POST', signal, cache: 'no-store', redirect: 'error', credentials: 'omit',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({ method, workspace, body: payload }),
  });
}

export function requestSky(name: string, method: string, payload?: unknown, signal?: AbortSignal) {
  if (!desktop && envelope && carried(name)) return envelopeRequest(name, method, payload, signal);
  // No OPTIONS round trip from a custom WebView scheme. Keep the ID out of
  // URLs and out of model requests, and never forward it across redirects.
  if (desktop && (name === 'workspace' || name === 'chats' || name === 'response' || name === 'voice')) {
    return fetch(apiPath(name) + '?desktop=1', {
      method: 'POST', signal, redirect: 'error', credentials: 'omit',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ method, workspace: name === 'response' ? undefined : workspace, body: payload }),
    });
  }
  const headers: Record<string, string> = {};
  if (payload !== undefined) headers['Content-Type'] = 'application/json';
  if (workspace && !catalog(name) && name !== 'response') {
    headers.Authorization = 'Bearer ' + workspace;
    // The same capability, in a header that is not a credential: a preview proxy in front of a
    // dev server is entitled to strip `authorization`, and when it does every read the app
    // makes is anonymous — which looks exactly like a workspace that cannot be opened.
    headers['X-Sky-Workspace'] = workspace;
  }
  return fetch(apiPath(name), {
    method, headers, signal, cache: 'no-store', body: payload === undefined ? undefined : JSON.stringify(payload),
  });
}

// A dev server compiles its dependency graph on the first request, and a cold preview can sit
// there for a while before an answer comes back. Twelve seconds was not always enough, and the
// failure looked like a broken workspace rather than a slow first paint.
function startupDeadline() {
  const limit = 20000;
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(limit);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), limit);
  return controller.signal;
}

export async function api<T = unknown>(name: string, method = 'GET', payload?: unknown, signal?: AbortSignal, progress?: (message: string) => void): Promise<T> {
  const startupRead = method === 'GET' && !signal && (catalog(name) || name === 'workspace' || name === 'chats');
  const timed = startupRead || (name === 'workspace' && method === 'POST' && !signal);
  const request = () => requestSky(name, method, payload, timed ? startupDeadline() : signal);
  // Retry transient reads once, never replay workspace creation or chat writes.
  let response = startupRead ? await request().catch(() => null) : await request();
  if (!response || (startupRead && (response.status === 408 || response.status >= 500))) {
    await new Promise(resolve => setTimeout(resolve, 600));
    response = await request();
  }
  // A workspace read can arrive anonymous even though the app sent the id, because a proxy in
  // front of a dev server is entitled to drop `authorization` — and may drop any header it does
  // not know. One 401 is answered by the envelope; if that works the session keeps using it.
  if (!desktop && !envelope && response.status === 401 && workspace && carried(name)) {
    // A failure here is the same 401 the plain request already had, so it changes nothing.
    const retried = await envelopeRequest(name, method, payload, timed ? startupDeadline() : signal);
    if (retried.ok) {
      envelope = true;
      response = retried;
    }
  }
  if (!response.ok && /^(?:images|search|voice|attachments|vision)\b/.test(name)) {
    const issue = await response.json().catch(() => null);
    throw new ApiError(issue?.error || 'Sky couldn’t complete this request. Try again shortly.', response.status);
  }
  if (!response.ok) throw new ApiError('Unable to access your workspace. Please try again.', response.status);
  if (name === 'images' && response.headers.get('content-type')?.includes('application/x-ndjson') && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parts: string[] = [];
    let pending = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        const lines = (pending + decoder.decode(value, { stream: !done })).split('\n');
        pending = done ? '' : lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const packet = JSON.parse(line);
          if (packet.error) throw new Error(packet.error);
          if (packet.status) progress?.(packet.status);
          if (packet.png) parts.push(packet.png);
          if (packet.done && (packet.image || parts.length)) {
            return { image: packet.image || 'data:image/png;base64,' + parts.join('') } as T;
          }
        }
        if (done) break;
      }
    } finally { reader.releaseLock(); }
    throw new Error('The image connection was interrupted. Please retry.');
  }
  if (name === 'images' && response.headers.get('content-type')?.startsWith('image/png')) {
    const png = await response.blob();
    return new Promise<T>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ image: reader.result } as T);
      reader.onerror = () => reject(new Error('Unable to read the generated image.'));
      reader.readAsDataURL(png);
    });
  }
  return response.json();
}

export async function openWorkspace() {
  if (starting) return starting;
  starting = (async () => {
    // A locked profile must not be mistaken for a first launch. Retry the
    // storage read before considering creation; never clear a saved ID on error.
    if (desktop && !workspace) workspace = localStorage.getItem(storageKey) || '';
    if (workspace) {
      try {
        return await api<Profile>('workspace');
      } catch (error) {
        // A saved workspace can be gone — deleted by a cleanup, or a database restored from a
        // backup — and the app used to keep asking for that id forever: every Retry repeated
        // the same 404 and the screen never left "Sky couldn't connect to your workspace."
        // "Not found" and "not yours" mean the id is dead, so it is forgotten and a fresh
        // workspace is opened. A timeout or a 5xx is transient: retrying it is the fix, and
        // throwing away the id would discard chats that are still there.
        if (!(error instanceof ApiError) || (error.status !== 404 && error.status !== 401)) throw error;
        workspace = '';
        try { localStorage.removeItem(storageKey); } catch { /* ephemeral browser */ }
      }
    }
    const result = await api<{ id: string }>('workspace', 'POST', {});
    if (!result.id) throw new Error('Workspace creation failed.');
    workspace = result.id;
    if (!desktop) try { localStorage.setItem(storageKey, workspace); } catch { /* ephemeral browser */ }
    if (desktop && !localStorage.getItem(storageKey)) localStorage.setItem(storageKey, workspace);
    return api<Profile>('workspace');
  })();
  try { return await starting; } finally { starting = undefined; }
}

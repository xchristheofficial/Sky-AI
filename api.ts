import type { Profile } from './types';
import { apiPath, desktop } from './desktop';

const storageKey = 'sky-guest-workspace';
let workspace = '';
try { workspace = localStorage.getItem(storageKey) || ''; } catch { /* ephemeral browser */ }
export const restoringDesktop = desktop && !!workspace;
let starting: Promise<Profile> | undefined;

const catalog = (name: string) => name === 'prompts' || name === 'modes' || name.startsWith('modes?');

export function requestSky(name: string, method: string, payload?: unknown, signal?: AbortSignal) {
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
  if (workspace && !catalog(name) && name !== 'response') headers.Authorization = 'Bearer ' + workspace;
  return fetch(apiPath(name), {
    method, headers, signal, cache: 'no-store', body: payload === undefined ? undefined : JSON.stringify(payload),
  });
}

function startupDeadline() {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(12000);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 12000);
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
  if (!response.ok && /^(?:images|search|voice|attachments|vision)\b/.test(name)) {
    const issue = await response.json().catch(() => null);
    throw new Error(issue?.error || 'Sky couldn’t complete this request. Try again shortly.');
  }
  if (!response.ok) throw new Error('Unable to access your workspace. Please try again.');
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
    if (!workspace) {
      const result = await api<{ id: string }>('workspace', 'POST', {});
      if (!result.id) throw new Error('Workspace creation failed.');
      workspace = result.id;
      if (!desktop) try { localStorage.setItem(storageKey, workspace); } catch { /* ephemeral browser */ }
    }
    if (desktop && !localStorage.getItem(storageKey)) localStorage.setItem(storageKey, workspace);
    return api<Profile>('workspace');
  })();
  try { return await starting; } finally { starting = undefined; }
}

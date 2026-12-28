// Public shell only. Never cache API calls, uploads, personal files or downloads.
const CACHE = 'sky-shell-5';
const SHELL = ['/', '/sky-192.png', '/sky-512.png', '/sky.webp', '/sky-mobile.webp', '/sky-night.webp', '/sky-cloud.webp', '/avatar.webp'];
const entryFiles = html => Array.from(html.matchAll(/(?:href|src)="(\/assets\/[\w.-]+\.(?:css|js))"/g), m => m[1]);

// A missing picture or font must never abort the install. Cache what the server
// has, remember what it doesn't, and let the fetch handler serve the next best
// thing. (cache.addAll rejects as a whole on a single 404.)
async function keep(cache, path) {
  try {
    await cache.add(new Request(path, { cache: 'reload' }));
    return true;
  } catch {
    return false;
  }
}

// The offline entry only needs the local React bundle and styles. Online-only
// scripts can't initialize without a connection, but the file editor can.
async function offlinePage(saved) {
  const files = entryFiles(await saved.text());
  const tags = files.map(path => path.endsWith('.css') ? `<link rel="stylesheet" href="${path}">` : `<script type="module" src="${path}"></script>`).join('');
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sky AI — Offline</title><link rel="icon" href="/sky-192.png">${tags}</head><body><div id="root"></div></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(path => keep(cache, path)));
    const shell = await cache.match('/');
    if (shell) {
      const html = await shell.text();
      const assets = entryFiles(html);
      await Promise.all(assets.map(path => keep(cache, path)));
      for (const asset of assets) {
        const saved = await cache.match(asset);
        if (!saved) continue;
        const source = await saved.text();
        // CSS points at fonts; a script points at the chunks it imports on demand
        // (the answer renderer, syntax highlighting, the sandboxed runner). Those are
        // separate files in the build, so offline needs them cached too — one level,
        // scripts only: the WebAssembly payloads stay network-only.
        const local = asset.endsWith('.css')
          ? Array.from(source.matchAll(/url\((\/assets\/[\w.-]+\.woff2)\)/g), m => m[1])
          : Array.from(source.matchAll(/import\("\.\/([\w-]+\.js)"\)/g), m => '/assets/' + m[1]);
        await Promise.all([...new Set(local)].slice(0, 12).map(path => keep(cache, path)));
      }
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('sky-shell-') && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  const home = req.mode === 'navigate' && url.pathname === '/';
  const asset = /^\/assets\/[\w.-]+\.(?:js|css|woff2|wasm|mjs)$/.test(url.pathname);
  if (!home && !asset && !/^\/(?:sky[\w-]*|avatar)\.(?:webp|png)$/.test(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = home ? '/' : req;
    const saved = await cache.match(key);
    if (asset && saved) return saved;
    try {
      const live = await fetch(req);
      if (live.ok && live.type === 'basic') await cache.put(key, live.clone()).catch(() => undefined);
      return live;
    } catch {
      if (home && saved) return offlinePage(saved);
      return saved || Response.error();
    }
  })());
});

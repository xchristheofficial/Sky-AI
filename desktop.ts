// The native window injects both the binding and a per-launch capability into
// its bundled document. Neither is available in the web app or a preview frame.
type NativeWindow = Window & {
  go?: { main: { WindowSession: {
    Action: (key: string, action: string) => Promise<string[]>;
    SaveDownload: (key: string, name: string, content: string) => Promise<void>;
  } } };
  runtime?: { BrowserOpenURL: (url: string) => void; ClipboardSetText: (value: string) => Promise<boolean> };
};
const host = window as NativeWindow;
const marker = window.top === window ? document.querySelector<HTMLMetaElement>('meta[name="sky-desktop"]') : null;
const key = marker?.content ?? '';
marker?.remove();
// The packaged document is ready before Wails installs its async bindings on
// some machines. API routing must never depend on when those bindings arrive.
export const desktop = /^[0-9a-f]{64}$/.test(key);
export const apiPath = (name: string) => (desktop ? 'https://jhj3yo.vercel.app' : '') + '/api/' + name;

async function nativeWindow() {
  if (!desktop) throw new Error('This action requires the Sky AI desktop app.');
  for (let attempt = 0; attempt < 30; attempt++) {
    const bridge = host.go?.main?.WindowSession;
    if (bridge) return bridge;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('Desktop controls aren’t ready. Try again in a moment.');
}

export async function deviceAction(action: string): Promise<string[]> {
  const bridge = await nativeWindow();
  try { return await bridge.Action(key, action); }
  catch { throw new Error('Your computer couldn’t complete this action. Check that the app is installed.'); }
}

function enableNativeWindow() {
  if (!Array.prototype.at) Object.defineProperty(Array.prototype, 'at', { value: function (i: number) {
    return this[i < 0 ? this.length + i : i];
  }, configurable: true, writable: true });
  // Some system WebKit builds don't expose secure-context APIs on app schemes.
  if (typeof crypto.randomUUID !== 'function') Object.defineProperty(crypto, 'randomUUID', { value: () => {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.*)$/, '$1-$2-$3-$4-$5');
  } });
  if (!('clipboard' in navigator)) Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: (text: string) => host.runtime!.ClipboardSetText(text) },
  });
  document.addEventListener('click', async event => {
    const link = event.target instanceof Element ? event.target.closest('a') : null;
    if (!link || event.defaultPrevented) return;
    event.preventDefault();
    if (link.download && link.protocol === 'blob:') {
      try {
        const file = await (await fetch(link.href)).blob();
        const encoded = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(reader.error);
          reader.onload = () => resolve(String(reader.result).split(',')[1]);
          reader.readAsDataURL(file);
        });
        const bridge = await nativeWindow();
        await bridge.SaveDownload(key, link.download, encoded);
      } catch { window.alert('Couldn’t save this download. Try a different file name or folder.'); }
    } else if (event.isTrusted && /^https?:$/.test(link.protocol)) {
      host.runtime?.BrowserOpenURL(link.href);
    }
  });
}

type InstallRequest = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
let installEvent: InstallRequest | null = null;
let installed = false;
export function installState() {
  if (desktop || installed || window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & {standalone?: boolean}).standalone) return 'installed';
  if (window.self !== window.top) return 'embedded';
  return installEvent ? 'prompt' : 'manual';
}
export const installChange = 'sky-install-change';
const changed = () => window.dispatchEvent(new Event(installChange));
export async function installWebApp() {
  const event = installEvent;
  if (!event) return;
  installEvent = null;
  try {
    await event.prompt();
    return (await event.userChoice).outcome;
  } finally { changed(); }
}
export function enableApp() {
  if (desktop) return enableNativeWindow();
  if (window.top !== window) return;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e as InstallRequest; changed(); });
  window.addEventListener('appinstalled', () => { installed = true; installEvent = null; changed(); });
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    void Promise.resolve().then(() => navigator.serviceWorker.register('/sky-worker.js', { updateViaCache: 'none' })).catch(() => { /* Private browsing can disable service workers. */ });
  }
}

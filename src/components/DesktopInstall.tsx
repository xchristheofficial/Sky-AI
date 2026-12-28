import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, Download, ExternalLink, Info, MonitorDown, X } from 'lucide-react';
import { installChange, installState, installWebApp } from '../lib/desktop';
import { showDialog } from '../lib/dialog';

const version = '1.0.4';
const editions = {
  windows: { label: 'Windows', file: 'Sky-AI-Setup.exe', detail: 'Windows 10 or 11 · x64 · EXE', how: 'Close Sky AI, run the installer and launch from Start. If prompted, install the WebView2 runtime.' },
  mac: { label: 'macOS', file: 'Sky-AI-macOS.zip', detail: 'Apple silicon & Intel · ZIP', how: 'Quit Sky AI, unzip the download and replace Sky AI in Applications. Launch it from there.' },
  linux: { label: 'Linux', file: 'sky-ai-amd64.deb', detail: 'Debian or Ubuntu · x64 · DEB', how: 'Close Sky AI, open the DEB with your software installer and launch Sky AI from Applications.' },
};
const platform = () => /Macintosh|Mac OS X/i.test(navigator.userAgent) ? 'mac' : /Linux/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent) ? 'linux' : 'windows';

export function DesktopInstall({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [os, setOS] = useState<keyof typeof editions>(platform);
  const [method, setMethod] = useState(installState);
  const [choice, setChoice] = useState('');
  const edition = editions[os];
  useEffect(() => {
    const modal = ref.current!;
    showDialog(modal);
    const refresh = () => setMethod(installState());
    window.addEventListener(installChange, refresh);
    return () => { window.removeEventListener(installChange, refresh); modal.close(); };
  }, []);
  const prompt = async () => {
    try {
      const result = await installWebApp();
      if (result) setChoice(result === 'accepted' ? 'Your browser is installing Sky AI.' : 'Installation canceled. You can install later from the browser menu.');
    } catch { setChoice('Open your browser menu to install Sky AI.'); }
  };
  return <dialog className="modal download-modal" aria-label="Download Sky AI" ref={ref} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className="download-inner">
      <div className="download-art"><img alt="" src="/sky-192.png" /><button className="icon-btn glass" aria-label="Close download" onClick={onClose}><X size={18} /></button></div>
      <div className="download-body">
        <h2>Sky AI for desktop</h2>
        <p>Use Sky AI in its own window. With SkyAct, you can also open apps, access folders and adjust sound.</p>
        <div className="act-tabs download-tabs" aria-label="Operating system">{(Object.keys(editions) as (keyof typeof editions)[]).map(key => <button key={key} aria-pressed={os === key} onClick={() => setOS(key)}>{editions[key].label}</button>)}</div>
        <a className="primary-btn download-package" href={`/desktop/${edition.file}?v=${version}`} download={edition.file}><Download size={17} />Download for {edition.label}</a>
        <small>v{version} · {edition.detail}</small>
        <div className="download-requirements"><Info size={16} /><div>{edition.how} To keep your desktop chats, update in place without clearing app data. Browser chats are separate.<p>These packages are unsigned. If your computer blocks installation, use the web app instead.</p></div></div>
        <details className="install-alternative" open={method === 'prompt' || method === 'embedded' || method === 'installed'}>
          <summary><MonitorDown size={17} />{method === 'installed' ? 'Web app installed' : 'Install as a web app'}<ChevronDown className="ml-auto" size={16} /></summary>
          <p>The web app keeps this browser’s chats and supports file editing, without desktop app or volume controls.</p>
          {method === 'embedded' ? <a className="install-link" href="/?install" rel="noopener noreferrer" target="_blank">Open Sky AI in a new tab to install <ArrowUpRight size={16} /></a> : method === 'prompt' ? <button className="install-link" onClick={() => void prompt()}>Install web app <ExternalLink size={15} /></button> : method === 'installed' ? <span className="install-link"><Check size={15} />Installed on this device</span> : <p>In Chrome or Edge, open the browser menu and choose <b>Install Sky AI</b> or <b>Install this site as an app</b>. In Safari on Mac, use <b>File → Add to Dock</b>.</p>}
          {choice && <p role="status">{choice}</p>}
        </details>
      </div>
    </div>
  </dialog>;
}

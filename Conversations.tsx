import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, CircleAlert, Copy, Download, FileText, LoaderCircle, PenLine, Play, RefreshCw, SquareMousePointer, Volume2, VolumeX, X } from 'lucide-react';
import 'highlight.js/styles/github-dark.css';
import { api } from '../lib/api';
import { showDialog } from '../lib/dialog';
import { SkyMark } from './Brand';
import { FileChip, PreviewButton, SourceList } from './ChatTools';
import { downloadURL } from '../lib/attachments';
import type { Notify, Source, Turn } from '../lib/types';

type Props = {
  turns: Turn[]; generating: boolean; status: string; error: string; onRetry: () => void;
  onEdit: (index: number, text: string) => void; notify: Notify; pendingSources: Source[];
  onSkyAct: (text: string) => void;
};

function CopyButton({ text, notify, code = false }: { text: string; notify: Notify; code?: boolean }) {
  const [copied, setCopied] = useState(false);
  return <button className={code ? 'copy-code' : 'icon-btn'} aria-label={copied ? 'Copied' : code ? 'Copy code' : 'Copy message'} title={copied ? 'Copied' : 'Copy'} onClick={async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1700);
    } catch { notify('Clipboard access is blocked by your browser.', true); }
  }}>
    {copied ? <Check size={15} /> : <Copy size={15} />}{code && (copied ? 'Copied' : 'Copy')}
  </button>;
}

function GeneratedImage({ image, prompt }: { image: string; prompt: string }) {
  const [src, setSrc] = useState('');
  const [dimensions, setDimensions] = useState('');
  const enlarged = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    let local = '';
    const load = async () => {
      const original = image.startsWith('data:image/png;base64,') ? image : (await api<{ src: string }>('images?id=' + encodeURIComponent(image), 'GET', undefined, abort.signal)).src;
      const response = await fetch(original, { signal: abort.signal, cache: 'no-store' });
      if (!response.ok) throw new Error('Image unavailable');
      const png = await response.blob();
      const signature = new DataView(await png.slice(0, 24).arrayBuffer());
      if (signature.getUint32(0) !== 0x89504e47 || signature.getUint32(4) !== 0x0d0a1a0a) throw new Error('Not a PNG');
      if (abort.signal.aborted) return;
      // The preview and both download links refer to exactly the same original
      // PNG bytes. Never save the signed URL, an HTML page or a canvas snapshot.
      local = URL.createObjectURL(png.slice(0, png.size, 'image/png'));
      setDimensions(`${signature.getUint32(16)} × ${signature.getUint32(20)}`);
      setSrc(local);
    };
    void load().catch(() => { if (!abort.signal.aborted) setFailed(true); });
    return () => { abort.abort(); if (local) URL.revokeObjectURL(local); };
  }, [image, attempt]);
  const save = <a className="flex items-center gap-1.5 font-medium text-[var(--accent)]" href={src} download="sky-image.png"><Download size={15} />Download PNG</a>;
  return <figure className="mt-1 w-full max-w-[430px] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
    <div className="grid aspect-square place-items-center bg-[var(--faint)]">
      {src ? <button className="size-full cursor-zoom-in" aria-label="View full image" title="View full image" onClick={() => { setZoom(true); showDialog(enlarged.current); }}><img className="size-full object-contain" src={src} alt={prompt} onError={() => { setSrc(''); setFailed(true); }} /></button> : failed ?
        <button className="text-[var(--accent)]" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Retry loading image</button> :
        <LoaderCircle aria-label="Loading image" className="animate-spin text-[var(--accent)]" />}
    </div>
    <figcaption className="flex items-center justify-between gap-2 px-4 py-3 text-xs text-[var(--sub)]">
      AI image{dimensions && ' · ' + dimensions}
      {src && save}
    </figcaption>
    {src && <dialog ref={enlarged} aria-label="Full image" className="modal image-modal" onClose={() => setZoom(false)} onClick={e => { if (e.target === enlarged.current) enlarged.current?.close(); }}>
      {zoom && <>
      <div className="flex items-center justify-between gap-3 px-4 py-2 text-xs"><span>{dimensions}</span><div className="ml-auto">{save}</div><button aria-label="Close image" className="icon-btn" onClick={() => enlarged.current?.close()}><X size={18} /></button></div>
      <img src={src} alt={prompt} className="max-h-[80dvh] w-full object-contain" />
      </>}
    </dialog>}
  </figure>;
}

// A fresh, time- and memory-limited WebAssembly interpreter per click. No host JS,
// filesystem, DOM, package loader or network APIs are passed into the sandbox.
async function evaluateSnippet(source: string) {
  const { getQuickJS } = await import('quickjs-emscripten');
  const vm = (await getQuickJS()).newContext();
  let out = '';
  try {
    const deadline = performance.now() + 750;
    vm.runtime.setInterruptHandler(() => performance.now() > deadline);
    vm.runtime.setMemoryLimit(12 * 1024 * 1024);
    vm.runtime.setMaxStackSize(256 * 1024);
    const print = vm.newFunction('print', (...args) => {
      if (out.length < 8000) out += args.map(arg => {
        const v = vm.dump(arg);
        return v && typeof v === 'object' ? JSON.stringify(v) : String(v);
      }).join(' ') + '\n';
    });
    vm.setProp(vm.global, 'print', print);
    print.dispose();
    const result = vm.evalCode('globalThis.console = { log: print, warn: print, error: print, info: print }; void 0;\n' + source);
    const handle = result.error ?? result.value;
    try {
      const value = vm.dump(handle);
      if (result.error) out += value?.message === 'interrupted' ? 'Stopped: execution time limit reached.' : `${value?.name || 'Error'}: ${value?.message || value}`;
      else if (value !== undefined && !out) out = typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value);
    } finally { handle.dispose(); }
    return out.slice(0, 8000).trimEnd() || 'Finished with no output. Try console.log() to print a value.';
  } finally { vm.dispose(); }
}

function CodeBlock({ source, language, notify, pending }: { source: string; language: string; notify: Notify; pending: boolean }) {
  const [output, setOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>();
  const [syntax, setSyntax] = useState('');
  const listing = useRef<HTMLPreElement>(null);
  const result = useRef<HTMLPreElement>(null);
  const content = draft ?? source;
  const name = language.toLowerCase();
  const runnable = /^(?:js|javascript|ecmascript)$/.test(name);
  const html = /^(?:html?|html5|xhtml)$/.test(name) || /^\s*<(?:!doctype html|html|head|body|div|section|button|style|main)\b/i.test(content);
  useLayoutEffect(() => {
    if (listing.current && pending) listing.current.scrollTop = listing.current.scrollHeight;
  }, [pending, source]);
  useEffect(() => {
    if (pending || editing || !name) return;
    let active = true;
    void import('highlight.js/lib/common').then(({ default: hljs }) => {
      if (active && hljs.getLanguage(name)) setSyntax(hljs.highlight(content, { language: name }).value);
    }).catch(() => { /* Keep readable plain text when syntax highlighting cannot load. */ });
    return () => { active = false; };
  }, [content, editing, name, pending]);
  useEffect(() => {
    if (output) result.current?.scrollIntoView({ block: 'nearest' });
  }, [output]);
  const download = () => {
    const ext = ({ python: 'py', javascript: 'js', typescript: 'ts', rust: 'rs', ruby: 'rb', bash: 'sh', csharp: 'cs', 'c++': 'cpp' } as Record<string, string>)[name] || name;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
    downloadURL(url, 'sky-code.' + (html ? 'html' : /^[a-z0-9]{1,10}$/.test(ext) ? ext : 'txt'));
    setTimeout(() => URL.revokeObjectURL(url), 45000);
  };
  const run = async () => {
    setBusy(true);
    try { setOutput(await evaluateSnippet(content)); }
    catch { setOutput('The isolated runner needs WebAssembly. Check browser support or download the code.'); }
    finally { setBusy(false); }
  };
  return <>
    <div className="code-head">
      <span className="truncate">{language || 'text'}</span>
      <div className="flex shrink-0 items-center gap-3">
        {!pending && <>
          {html && <PreviewButton compact content={content} />}
          {runnable && <button className="copy-code" disabled={busy} title="Run standalone JavaScript in isolation" onClick={run}>{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Play size={14} />}Run</button>}
          <button className="copy-code" aria-label={editing ? 'Done' : 'Edit code'} title="Edit a local copy" onClick={() => { setSyntax(''); setEditing(!editing); }}>{editing ? 'Done' : <PenLine size={15} />}</button>
          <button title="Download code" aria-label="Download code" onClick={download}><Download size={15} /></button>
        </>}
        <CopyButton text={content} notify={notify} code />
      </div>
    </div>
    {editing ? <div className="p-3">
      <textarea className="snippet-editor" spellCheck={false} aria-label="Code editor" rows={Math.max(4, Math.min(14, content.split('\n').length))} value={content} onChange={e => { setDraft(e.target.value); setOutput(''); }} />
      <div className="flex justify-between text-xs text-slate-300">Edits are local to this view.<button onClick={() => { setDraft(undefined); setOutput(''); }}>Reset</button></div>
    </div> : <pre ref={listing}>{syntax ? <code dangerouslySetInnerHTML={{ __html: syntax }} /> : <code>{content}</code>}</pre>}
    {output && <div className="border-t border-slate-600"><div className="code-head">Output · isolated JavaScript<button aria-label="Close output" onClick={() => setOutput('')}><X size={15} /></button></div><pre ref={result} className="scroll-mb-14 whitespace-pre-wrap" role="status">{output}</pre></div>}
  </>;
}

const Answer = memo(function Answer({ text, notify, pending, sources }: { text: string; notify: Notify; pending: boolean; sources?: Source[] }) {
  if (/^\s*<(?:!doctype html|html)\b/i.test(text)) return <div className="markdown"><div className="code-wrapper"><CodeBlock source={text} language="html" notify={notify} pending={pending} /></div></div>;
  const body = !sources?.length || text.includes('```') ? text : text.replace(/\[(\d+)\](?!\()/g, (_, i) => sources[Number(i) - 1] ? `[${i}](#sky-web-${i})` : '');
  return <div className="markdown"><Markdown remarkPlugins={[remarkGfm]} components={{
    pre: ({ children }) => <div className="code-wrapper">{children}</div>,
    code: ({ className, children }) => {
      const source = String(children);
      const language = className?.replace('language-', '');
      if (!language && !source.includes('\n')) return <code>{source}</code>;
      return <CodeBlock source={source.trimEnd()} language={language || ''} notify={notify} pending={pending} />;
    },
    table: ({ children }) => <div className="table-wrapper"><table>{children}</table></div>,
    a: ({ href, children }) => {
      const number = href?.match(/^#sky-web-(\d+)$/)?.[1];
      const source = number && sources?.[Number(number) - 1];
      if (source) return <a className="source-citation" href={source.url} title={source.title} aria-label={`Source ${number}: ${source.title}`} rel="noopener noreferrer" target="_blank">{number}</a>;
      if (sources?.length && !sources.some(s => s.url === href)) return <span>{children}</span>;
      return <a href={href} rel="noopener noreferrer" target="_blank">{children}</a>;
    },
    img: ({ alt }) => <span>{alt}</span>,
  }}>{body}</Markdown></div>;
});

export function Conversations({ turns, generating, status, error, onRetry, onEdit, notify, pendingSources, onSkyAct }: Props) {
  const [editing, setEditing] = useState<number>();
  const [edited, setEdited] = useState('');
  const [speaking, setSpeaking] = useState<number>();
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  useEffect(() => () => { if (speech.current) window.speechSynthesis?.cancel(); }, []);
  const speak = (text: string, i: number) => {
    if (!window.speechSynthesis) { notify('Reading aloud is unavailable on this device.', true); return; }
    window.speechSynthesis.cancel();
    if (speaking === i) { setSpeaking(undefined); return; }
    const utterance = new SpeechSynthesisUtterance(text.replace(/[#*_`]/g, ''));
    utterance.onend = () => { if (speech.current === utterance) setSpeaking(undefined); };
    utterance.onerror = event => {
      if (speech.current !== utterance) return;
      setSpeaking(undefined);
      if (!['interrupted', 'canceled'].includes(event.error)) notify('Unable to read aloud. Please check the speech settings on your device.', true);
    };
    speech.current = utterance;
    setSpeaking(i);
    window.speechSynthesis.speak(utterance);
  };
  const waiting = generating && turns.at(-1)?.role !== 'assistant';
  return <div className="conversation" aria-label="Conversation">
    {turns.map((turn, index) => {
      const last = index === turns.length - 1;
      const user = turn.role === 'user';
      return <article key={index} className={user ? 'user-turn' : 'sky-turn'}>
        {user ? editing === index ? <div className="edit-turn">
          <textarea aria-label="Edit your message" value={edited} rows={3} onChange={e => setEdited(e.target.value)} autoFocus maxLength={12000} />
          <div className="flex justify-end gap-2"><button className="secondary-btn" onClick={() => setEditing(undefined)}>Cancel</button>
            <button className="primary-btn" disabled={!edited.trim()} onClick={() => { setEditing(undefined); onEdit(index, edited.trim()); }}>Send</button></div>
        </div> : <div className="user-bubble">
          {turn.document?.files?.length ? <div className="file-tray">{turn.document.files.map((file, i) => <FileChip file={file} key={file.id ?? file.name + i} notify={notify} />)}</div> : turn.document && <div className="file-line"><FileText size={16} /><span className="truncate">{turn.document.name}</span></div>}
          {turn.document && /\.html?$/i.test(turn.document.name) && turn.document.text && (turn.document.files?.length ?? 1) === 1 && <PreviewButton content={turn.document.text} />}
          {turn.text}
        </div> : <>
          <div className="speaker"><SkyMark size={28} />Sky AI</div>
          {turn.image ? <GeneratedImage key={turn.image.slice(-140)} image={turn.image} prompt={turn.text} /> : <Answer text={turn.text} sources={turn.sources} notify={notify} pending={generating && last} />}
          {!!turn.sources?.length && <SourceList sources={turn.sources} />}
        </>}
        {editing !== index && !(generating && last && !user) && <div className="turn-actions">
          <CopyButton text={turn.text} notify={notify} />
          {!user && !turn.image && <button className="icon-btn" aria-label="Edit in SkyAct" title="Edit and save in SkyAct" onClick={() => onSkyAct(turn.text)}><SquareMousePointer size={15} /></button>}
          {user && index >= turns.length - 2 && !generating && <button className="icon-btn" title="Edit message" aria-label="Edit message" onClick={() => { setEditing(index); setEdited(turn.text); }}><PenLine size={15} /></button>}
          {!user && !turn.image && <button className="icon-btn" title={speaking === index ? 'Stop reading' : 'Read aloud'} aria-label={speaking === index ? 'Stop reading' : 'Read aloud'} onClick={() => speak(turn.text, index)}>{speaking === index ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>}
          {!user && last && !generating && <button className="icon-btn" title={turn.image ? 'Generate another version' : 'Regenerate response'} aria-label={turn.image ? 'Generate another version' : 'Regenerate response'} onClick={onRetry}><RefreshCw size={15} /></button>}
        </div>}
      </article>;
    })}
    {waiting && <div className="speaker thinking" role="status"><SkyMark size={28} />{status}<span className="loading-dots"><i /><i /><i /></span></div>}
    {waiting && !!pendingSources.length && <SourceList sources={pendingSources} />}
    {!generating && (error || turns.at(-1)?.role === 'user') && <div className="reply-error" role="alert"><CircleAlert size={17} /><span>{error || 'This response was interrupted.'}</span><button onClick={onRetry}><RefreshCw size={14} />Retry</button></div>}
  </div>;
}

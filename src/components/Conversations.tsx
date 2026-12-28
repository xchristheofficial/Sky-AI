import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { CircleAlert, Download, FileText, LoaderCircle, PenLine, RefreshCw, SquareMousePointer, Volume2, VolumeX, X } from 'lucide-react';
import { api } from '../lib/api';
import { showDialog } from '../lib/dialog';
import { SkyMark } from './Brand';
import { CopyButton } from './CopyButton';
import LazyBoundary from './LazyBoundary';
import { FileChip, PreviewButton, SourceList } from './ChatTools';
import type { Notify, Source, Turn } from '../lib/types';

// react-markdown + remark-gfm are ~1/4 of the entry chunk, and a first-load visitor
// may never read an answer. The renderer is its own chunk, warmed the moment a reply
// starts so the first token does not wait for it.
const AnswerBody = lazy(() => import('./AnswerBody'));

const plain = (text: string) => text.replace(/^\s{0,3}#{1,6}\s+/gm, '').replace(/```[\w+#.-]*\n?/g, '');

type Props = {
  turns: Turn[]; generating: boolean; status: string; error: string; onRetry: () => void;
  onEdit: (index: number, text: string) => void; notify: Notify; pendingSources: Source[];
  onSkyAct: (text: string) => void;
};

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

export function Conversations({ turns, generating, status, error, onRetry, onEdit, notify, pendingSources, onSkyAct }: Props) {
  const [editing, setEditing] = useState<number>();
  const [edited, setEdited] = useState('');
  const [speaking, setSpeaking] = useState<number>();
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  useEffect(() => { if (generating) void import('./AnswerBody'); }, [generating]);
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
  // A screen reader hears "Sky is thinking" from the status line, but nothing when the
  // answer lands: a reply that is already on screen is not announced by itself.
  const [announcement, setAnnouncement] = useState('');
  const wasGenerating = useRef(false);
  useEffect(() => {
    const last = turns.at(-1);
    if (wasGenerating.current && !generating && !error && last?.role === 'assistant' && last.text) {
      setAnnouncement('Answer ready. ' + last.text
        .replace(/```[^`]*```/g, ' code block ')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[#*_`>|]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300));
    }
    wasGenerating.current = generating;
  }, [generating, turns, error]);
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
          {turn.image ? <GeneratedImage key={turn.image.slice(-140)} image={turn.image} prompt={turn.text} /> : <LazyBoundary fallback={<div className="markdown whitespace-pre-wrap">{plain(turn.text)}</div>}>
            <Suspense fallback={<div className="markdown whitespace-pre-wrap">{plain(turn.text)}</div>}>
              <AnswerBody text={turn.text} sources={turn.sources} notify={notify} pending={generating && last} />
            </Suspense>
          </LazyBoundary>}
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
    <div className="sr-only" role="status" aria-live="polite">{announcement}</div>
    {!generating && (error || turns.at(-1)?.role === 'user') && <div className="reply-error" role="alert"><CircleAlert size={17} /><span>{error || 'This response was interrupted.'}</span><button onClick={onRetry}><RefreshCw size={14} />Retry</button></div>}
  </div>;
}

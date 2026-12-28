import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ArrowUp, AudioLines, Check, ChevronDown, CloudUpload, Globe2, LoaderCircle, Mic, Plus, Square, X } from 'lucide-react';
import type { Mode, DocumentText, Notify } from '../lib/types';
import { groupFiles, stageFiles } from '../lib/attachments';
import { htmlSource } from '../lib/assistant';
import { FileChip, PreviewButton } from './ChatTools';
import { ModeIcon } from './Brand';

type Props = {
  ref: RefObject<HTMLTextAreaElement | null>; draft: string; setDraft: (s: string) => void; active: boolean;
  documentText?: DocumentText; setDocumentText: (s?: DocumentText) => void; mode?: Mode; modes: Mode[]; retryModes?: () => void; onMode: (mode: Mode) => void;
  onSend: () => void; generating: boolean; onStop: () => void; notify: Notify; temporary: boolean;
  searchWeb: boolean; toggleSearch: () => void; imageStyle: string; onStyle: (s: string) => void; preparing: string; onVoice: () => void;
};

type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: (e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
  onerror: (e: { error: string }) => void; onend: () => void;
  start: () => void; stop: () => void; abort: () => void;
};
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

export function Composer({ ref, draft, setDraft, active, documentText, setDocumentText, mode, modes, retryModes, onMode, onSend, generating, onStop, notify, temporary, searchWeb, toggleSearch, imageStyle, onStyle, preparing, onVoice }: Props) {
  const [modeMenu, setModeMenu] = useState(false);
  const [listening, setListening] = useState(false);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const mounted = useRef(true);
  const fileInput = useRef<HTMLInputElement>(null);
  const recognition = useRef<Recognition | null>(null);
  const modeWrapper = useRef<HTMLDivElement>(null);
  const [openAbove, setOpenAbove] = useState(false);
  const drawing = mode?.key === 'image';
  const preview = documentText?.files?.length === 1 && /\.html?$/i.test(documentText.name) ? documentText.files[0].extracted : htmlSource(draft);

  useLayoutEffect(() => {
    if (ref.current) {
      const el = ref.current;
      el.style.height = '0px';
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [ref, draft, active]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; recognition.current?.abort(); recognition.current = null; };
  }, []);
  useEffect(() => {
    const outside = (e: PointerEvent) => { if (!modeWrapper.current?.contains(e.target as Node)) setModeMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setModeMenu(false); };
    if (modeMenu) { document.addEventListener('pointerdown', outside); document.addEventListener('keydown', esc); }
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', esc); };
  }, [modeMenu]);

  const handleFiles = async (files: File[]) => {
    if (!files.length || reading || preparing) return;
    if (drawing && mode) { onMode(mode); notify('Switched to chat to read your attachments.'); }
    setReading(true);
    try {
      const result = await stageFiles(files, documentText?.files);
      if (!mounted.current) return;
      setDocumentText(result);
      ref.current?.focus();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not attach these files.', true);
    } finally { setReading(false); }
  };
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
      if (!document.querySelector('dialog[open]')) setDragging(true);
    };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false); };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault(); setDragging(false);
      if (!document.querySelector('dialog[open]')) void handleFiles(Array.from(e.dataTransfer.files));
    };
    window.addEventListener('dragover', over); window.addEventListener('dragleave', leave); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  });

  const voice = () => {
    if (listening) { recognition.current?.stop(); return; }
    const win = window as SpeechWindow;
    const Recognizer = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Recognizer) { notify('Voice typing isn’t supported by this browser. Try Chrome or Safari.', true); return; }
    try {
      const recog = new Recognizer();
      recognition.current = recog;
      recog.lang = navigator.language;
      recog.interimResults = true;
      recog.continuous = false;
      recog.onresult = event => {
        if (recognition.current !== recog) return;
        const words = Array.from(event.results, row => row[0].transcript).join(' ');
        setDraft((draft + (draft ? ' ' : '') + words).slice(0, 12000));
      };
      recog.onend = () => { setListening(false); recognition.current = null; };
      recog.onerror = event => {
        if (event.error === 'aborted') return;
        notify(event.error === 'not-allowed' ? 'Microphone access is blocked. Allow it in your browser to use voice typing.' : event.error === 'no-speech' ? 'No speech detected. Try speaking again.' : 'Voice typing is unavailable. Check the microphone and try again.', true);
        setListening(false);
      };
      recog.start();
      setListening(true);
    } catch { notify('Couldn’t start voice typing on this device.', true); }
  };
  const ready = !!mode && !reading && !!(draft.trim() || documentText) && (!drawing || draft.length <= 420);
  const submit = () => {
    if (!ready || generating) return;
    recognition.current?.stop(); recognition.current = null;
    setListening(false);
    setModeMenu(false);
    onSend();
  };

  return <div className={`composer ${dragging ? 'drag-over' : ''}`}>
    {dragging && <div className="sky-dropzone"><CloudUpload size={31} /><strong>Drop images or files here</strong><span>Up to 5 files · 25 MB each</span></div>}
    {!!documentText?.files?.length && <div className="file-tray">{documentText.files.map((file, i) => <FileChip key={file.name + i} file={file} notify={notify} remove={() => { if (!preparing) setDocumentText(groupFiles(documentText.files!.filter((_, n) => n !== i))); }} />)}</div>}
    {preview && !drawing && !preparing && <PreviewButton content={preview} />}
    {preparing && <div className="preparing" role="status"><LoaderCircle size={15} className="animate-spin" /><span className="truncate">{preparing}</span></div>}
    {drawing && <div className="art-options mb-2 flex items-center gap-2 px-1.5 text-xs text-[var(--sub)]">
      <select aria-label="Image style" value={imageStyle} onChange={e => onStyle(e.target.value)}>
        <option value="auto">Auto style</option><option value="photo">Photo</option><option value="illustration">Illustration</option><option value="render">3D render</option><option value="watercolor">Watercolor</option><option value="pixel">Pixel art</option>
      </select>
      <span className="mr-auto">2048 × 2048 PNG</span>
      <button type="button" className="icon-btn" aria-label="Exit image mode" onClick={() => onMode(mode)}><X size={15} /></button>
    </div>}
    <textarea ref={ref} rows={1} maxLength={drawing ? 420 : 12000} className="message-input" aria-label={drawing ? 'Describe your image' : 'Message Sky AI'} value={draft} onChange={e => setDraft(e.target.value)}
      disabled={!!preparing} onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); void handleFiles(Array.from(e.clipboardData.files)); } }}
      placeholder={listening ? 'Listening…' : drawing ? 'Describe the image you want to create…' : searchWeb ? 'Search the web…' : mode?.key === 'code' ? 'Describe what to build or paste code to debug…' : temporary ? 'Ask in a temporary chat…' : 'Ask Sky anything...'}
      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
    <div className="composer-controls flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        <input type="file" ref={fileInput} hidden multiple onChange={e => { void handleFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
        <button className="add-file icon-btn" aria-label="Add images and files" title="Add images and files · 25 MB each" disabled={!!preparing || reading} onClick={() => fileInput.current?.click()}>{reading ? <LoaderCircle size={18} className="animate-spin" /> : <Plus size={20} />}</button>
        <div className="relative" ref={modeWrapper}>
          {retryModes ? <button className="mode-picker" title="Response modes couldn’t load" onClick={retryModes}>Retry modes</button> : <button className="mode-picker" title="Response mode" aria-expanded={modeMenu} disabled={!mode} onClick={e => { setOpenAbove(active || window.innerHeight - e.currentTarget.getBoundingClientRect().bottom < 392); setModeMenu(!modeMenu); }}>
            {mode ? <><ModeIcon value={mode.key} /><span>{mode.name}</span><ChevronDown className={modeMenu ? 'rotate-180' : ''} size={15} /></> : <><LoaderCircle size={16} className="animate-spin" />Connecting…</>}
          </button>}
          {modeMenu && <div className={`popup mode-menu ${openAbove ? 'above' : ''}`} role="menu">
            <small>Response mode</small>
            {modes.map(item => <button key={item.key} role="menuitemradio" aria-checked={mode?.key === item.key} onClick={() => { onMode(item); setModeMenu(false); ref.current?.focus(); }}>
              <ModeIcon value={item.key} size={18} /><span><strong>{item.name}</strong><small>{item.description}</small></span>{mode?.key === item.key && <Check size={17} className="ml-auto icon-blue" />}
            </button>)}
          </div>}
        </div>
        {!drawing && <button className="web-toggle" aria-label="Search the web" aria-pressed={searchWeb} title={searchWeb ? 'Turn off web search' : 'Search online using your message'} onClick={toggleSearch}><Globe2 size={17} /><span>Search</span></button>}
      </div>
      <div className="flex items-center gap-2.5">
        <button className={`icon-btn mic ${listening ? 'listening' : ''}`} onClick={voice} aria-label={listening ? 'Stop voice typing' : 'Voice typing'} title={listening ? 'Stop voice typing' : 'Voice typing'}><Mic size={20} /></button>
        {!drawing && <button className="icon-btn live-voice-button" disabled={!mode || !!preparing} onClick={() => { recognition.current?.abort(); setListening(false); setModeMenu(false); onVoice(); }} aria-label="Start live voice conversation" title="Live voice conversation"><AudioLines size={20} /></button>}
        {generating ? <button className="send-btn" aria-label="Stop generating" title="Stop generating" onClick={onStop}><Square size={15} fill="currentColor" /></button> :
          <button className="send-btn" title={drawing ? 'Generate image' : 'Send message'} aria-label={drawing ? 'Generate image' : 'Send message'} disabled={!ready} onClick={submit}><ArrowUp size={22} strokeWidth={2.25} /></button>}
      </div>
    </div>
  </div>;
}

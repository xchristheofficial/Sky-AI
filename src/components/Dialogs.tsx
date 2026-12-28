import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, ChevronRight, CircleAlert, LoaderCircle, MessageSquare, Moon, Pin, Search as SearchIcon, Sun, Trash2, X } from 'lucide-react';
import type { Chat, Profile, Prompt } from '../lib/types';
import { api } from '../lib/api';
import { showDialog } from '../lib/dialog';
import { CategoryIcon } from './Brand';

type Base = { onClose: () => void };
function Modal({ onClose, title, children, small }: Base & { title: string; children: ReactNode; small?: boolean }) {
  const element = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = element.current!;
    showDialog(dialog);
    dialog.querySelector<HTMLElement>('[data-focus]')?.focus();
    return () => dialog.close();
  }, []);
  return <dialog ref={element} className={'modal ' + (small ? 'small-modal' : '')} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === element.current) onClose(); }}>
    <div className="modal-inner">
      <header className="dialog-head"><h2>{title}</h2><button className="icon-btn" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></header>
      {children}
    </div>
  </dialog>;
}

function Filter({ text, value, set, auto }: { text: string; value: string; set: (s: string) => void; auto?: boolean }) {
  return <div className="filter-input"><SearchIcon size={18} /><input data-focus={auto || undefined} placeholder={text} aria-label={text} value={value} onChange={e => set(e.target.value)} />{value && <button aria-label="Clear search" onClick={() => set('')}><X size={16} /></button>}</div>;
}

export function Search({ chats, onClose, onChoose }: Base & { chats: Chat[]; onChoose: (chat: Chat) => void }) {
  const [query, setQuery] = useState('');
  const term = query.toLowerCase().trim();
  const items = chats.filter(c => c.title.toLowerCase().includes(term) || c.messages.some(m => m.text.toLowerCase().includes(term)));
  return <Modal title="Search chats" onClose={onClose}>
    <div onKeyDown={e => { if (e.key === 'Enter' && items[0]) onChoose(items[0]); }}><Filter text="Search titles and messages" value={query} set={setQuery} auto /></div>
    <div className="results">
      {!items.length && <p className="empty-results">{term ? 'No matching conversations. Try a different phrase.' : 'Your saved chats will appear here.'}</p>}
      {items.map(item => {
        const message = item.messages.find(m => m.text.toLowerCase().includes(term)) || item.messages[0];
        return <button className="search-result" key={item.id} onClick={() => onChoose(item)}>
          {item.pinned ? <Pin size={17} /> : <MessageSquare size={17} />}<span><strong className="truncate">{item.title}</strong><small className="truncate">{message?.text}</small></span><ChevronRight size={15} />
        </button>;
      })}
    </div>
  </Modal>;
}

export function Library({ prompts, loading, retry, onClose, category, onChoose }: Base & { prompts: Prompt[]; loading: boolean; retry?: () => void; category: string; onChoose: (s: string) => void }) {
  const [choice, setChoice] = useState(category);
  const [query, setQuery] = useState('');
  const categories = [...new Set(prompts.map(p => p.category))];
  const visible = prompts.filter(p => (!choice || p.category === choice) && `${p.title} ${p.body}`.toLowerCase().includes(query.toLowerCase().trim()));
  return <Modal title="Prompt library" onClose={onClose}>
    <Filter text="Find a prompt" value={query} set={setQuery} />
    <div className="category-tabs">
      <button aria-pressed={!choice} onClick={() => setChoice('')}>All</button>
      {categories.map(c => <button key={c} aria-pressed={choice === c} onClick={() => setChoice(c)}>{c}</button>)}
    </div>
    <div key={choice} className="results library-grid">
      {!visible.length && <p className="empty-results col-span-full" role="status">{loading ? 'Loading prompts…' : retry ? <>The prompt library couldn’t load. <button className="underline" onClick={retry}>Retry</button></> : 'No prompts found. Try another search or category.'}</p>}
      {visible.map(p => <button key={p.id} className="prompt-card" onClick={() => onChoose(p.body)}>
        <span><CategoryIcon category={p.category} size={18} /><ArrowUpRight className="ml-auto" size={16} /></span>
        <strong>{p.title}</strong><small>{p.body}</small>
      </button>)}
    </div>
  </Modal>;
}

function useSubmit() {
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const run = async (action: () => Promise<void>) => {
    if (saving) return;
    setSaving(true); setError('');
    try { await action(); } catch { setError('Your changes could not be saved. Please try again.'); } finally { setSaving(false); }
  };
  return { saving, run, error, setError };
}

function Actions({ label, onClose, busy, danger }: Base & { busy: boolean; label: string; danger?: boolean }) {
  return <div className="dialog-actions"><button type="button" className="secondary-btn" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" disabled={busy} className={danger ? 'delete-btn' : 'primary-btn'}>{busy && <LoaderCircle className="animate-spin" size={16} />}{label}</button></div>;
}
function FormError({ error }: { error: string }) {
  return error ? <div role="alert" className="form-error"><CircleAlert size={15} />{error}</div> : null;
}

type TrainingReport = { outcome: string; limitations: string; scenario: string; corpus: string; compute: string; duration: string };

function ModelTrainingReport() {
  const [report, setReport] = useState<TrainingReport | null>();
  const load = () => {
    setReport(undefined);
    void api<TrainingReport>('modes?report=training').then(setReport).catch(() => setReport(null));
  };
  return <details className="group mt-3 border-t border-[var(--line-deep)] pt-2.5" onToggle={e => { if (e.currentTarget.open && !report) load(); }}>
    <summary className="flex cursor-pointer list-none items-center gap-2 font-medium text-[var(--ink)]">
      Model training report<ChevronRight size={15} className="ml-auto transition-transform group-open:rotate-90" />
    </summary>
    <div className="mt-2 space-y-2">
      {report === undefined ? <span role="status" className="flex items-center gap-2"><LoaderCircle size={14} className="animate-spin" />Loading report…</span> : report === null ?
        <p role="alert">Couldn’t load the report. <button type="button" className="underline" onClick={load}>Retry</button></p> : <>
          <p className="text-[var(--ink)]">{report.outcome}</p>
          <p>{report.limitations}</p>
          <strong className="pt-2">{report.scenario}</strong>
          <p><b>Data:</b> {report.corpus}</p>
          <p><b>Compute:</b> {report.compute}</p>
          <p><b>Time:</b> {report.duration}</p>
        </>}
    </div>
  </details>;
}

export function Settings({ profile, onClose, onSave, onClear }: Base & { profile: Profile; onSave: (changes: Partial<Profile>) => Promise<void>; onClear: () => void }) {
  const [name, setName] = useState(profile.name);
  const [theme, setTheme] = useState(profile.theme);
  const [instructions, setInstructions] = useState(profile.instructions);
  const { saving, run, error, setError } = useSubmit();
  return <Modal title="Settings" onClose={onClose} small>
    <form className="dialog-form" onSubmit={e => {
      e.preventDefault();
      if (!name.trim()) return setError('Enter a display name.');
      void run(() => onSave({ name: name.trim(), theme, instructions: instructions.trim() }));
    }}>
      <label>Display name<input maxLength={40} value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="setting-line"><span>Appearance</span><div className="theme-switch"><button type="button" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}><Sun size={15} />Light</button><button type="button" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}><Moon size={15} />Dark</button></div></div>
      <label>Custom instructions<textarea rows={3} placeholder="How would you like Sky to respond?" maxLength={320} value={instructions} onChange={e => setInstructions(e.target.value)} /></label>
      <div className="privacy-note">
        <strong>Personal workspace</strong><p>Saved chats, images and attachments are linked to this browser. Temporary chats aren’t saved.</p>
        <details className="group mt-3 border-t border-[var(--line-deep)] pt-2.5">
          <summary className="flex cursor-pointer list-none items-center gap-2 font-medium text-[var(--ink)]">
            What Sky can do<span className="ml-auto text-xs font-normal text-[var(--sub)]">No API key needed</span>
            <ChevronRight size={15} className="transition-transform group-open:rotate-90" />
          </summary>
          <div className="mt-2 space-y-2">
            <p><b>SkyAct:</b> Choose SkyAct in the sidebar or type <code>/act</code> and a task. Review file edits before saving. Choose Download Sky AI for desktop shortcuts and sound controls. These are approved actions, not unattended remote access.</p>
            <p><b>Search:</b> Turn the globe blue to look up each question online. Follow-ups may reuse the last search topic. Sky ranks results against your question and links to the evidence. Check publication dates for time-sensitive answers.</p>
            <p><b>Files:</b> Use +, drop or paste up to 5 files, 25 MB each. Sky reads selected text from documents, code, spreadsheets and text PDFs, and estimates descriptions and text in pictures. Unsupported files remain downloadable, not analyzed. Text extraction is limited to 50,000 characters per message.</p>
            <p><b>Sky Code:</b> Edit and download snippets, run standalone JavaScript, or preview HTML with inline CSS and scripts. Previews are isolated without external resources. Other languages need their own runtime. Always check generated code.</p>
            <p><b>Sky Image:</b> Choose Create image or type <code>/image</code>. Describe the subject, setting, lighting and style. Sky uses SANA-Sprint on the server and enhances the result to a 2048 × 2048 PNG. Variations are new renders. If the main renderer is unavailable, Sky indicates when it uses the faster <a className="underline" href="https://huggingface.co/FraserB-dev/sdxs-512-dreamshaper-onnx/blob/main/LICENSE.md" target="_blank" rel="noopener noreferrer">SDXS model</a>.</p>
            <p><b>Live voice:</b> Choose the waveform and allow microphone access. Speak in English and pause briefly. Sky speaks as it answers, and you can interrupt it. Your browser’s speech service or Sky processes your voice. Sky doesn’t store audio. Saved chats keep the transcript. The separate mic types what you say.</p>
            <p><b>Requirements:</b> Sky runs its AI models on the server. You need an internet connection, not a local GPU or a model download. High-detail images can take a few minutes.</p>
          </div>
        </details>
        <ModelTrainingReport />
      </div>
      <button type="button" className="danger flex w-fit items-center gap-2" onClick={onClear}><Trash2 size={16} />Clear all chats</button>
      <FormError error={error} /><Actions label="Save changes" busy={saving} onClose={onClose} />
    </form>
  </Modal>;
}

export function RenameDialog({ title, onSave, onClose }: Base & { title: string; onSave: (s: string) => Promise<void> }) {
  const [name, setName] = useState(title);
  const { saving, run, error, setError } = useSubmit();
  return <Modal title="Rename chat" onClose={onClose} small><form className="dialog-form" onSubmit={e => {
    e.preventDefault();
    if (!name.trim()) return setError('Enter a title for this chat.');
    void run(() => onSave(name.trim()));
  }}>
    <label>Chat title<input data-focus value={name} maxLength={100} onChange={e => setName(e.target.value)} onFocus={e => e.target.select()} /></label>
    <FormError error={error} /><Actions label="Save" busy={saving} onClose={onClose} />
  </form></Modal>;
}
export function ConfirmDialog({ title, description, label, onConfirm, onClose }: Base & { title: string; description: string; label: string; onConfirm: () => Promise<void> }) {
  const { saving, run, error } = useSubmit();
  return <Modal title={title} onClose={onClose} small><form className="dialog-form" onSubmit={e => { e.preventDefault(); void run(onConfirm); }}>
    <p className="confirm-text">{description}</p><FormError error={error} /><Actions label={label} busy={saving} onClose={onClose} danger />
  </form></Modal>;
}

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, Calculator, Check, ChevronRight, CircleAlert, Copy, Download, FilePenLine, FilePlus2, FileText, Folder, FolderOpen, FolderPlus, HardDrive, LoaderCircle, Monitor, MonitorCog, MonitorDown, RefreshCw, Save, ScanLine, ShieldCheck, Sparkles, SquareMousePointer, Undo2, Volume2, X } from 'lucide-react';
import { api } from '../lib/api';
import { downloadURL } from '../lib/attachments';
import { desktop, deviceAction } from '../lib/desktop';
import { showDialog } from '../lib/dialog';
import { canPick, commitFile, deviceTools, downloadFile, downloadFolder, draftWithSky, localIssue, newDirectory, openLocal, pickers, planTask, readEntries, sameTarget, validateName } from '../lib/skyact';
import type { ActFile, ActStart, DeviceTool, Directory, Entry, FileDraft, Plan, Project } from '../lib/skyact';
import type { Mode, Profile, Prompt } from '../lib/types';
import { PreviewButton } from './ChatTools';
import { DesktopInstall } from './DesktopInstall';
import './skyact.css';

type Props = { start: ActStart; profile?: Profile; modes: Mode[]; prompts: Prompt[]; onClose: () => void };
type Review = Extract<Plan, { kind: 'device' | 'ai' | 'capture' }> | { kind: 'save' | 'undo' | 'close' | 'discard' | 'describe' };
const openDraft = (draft: FileDraft): ActFile => ({ ...draft, dirty: true, initial: '' });
const separate = window.self !== window.top;

export function SkyAct({ start, profile, modes, prompts, onClose }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const entry = useRef<HTMLTextAreaElement>(null);
  const cancellation = useRef<AbortController | null>(null);
  const [install, setInstall] = useState(false);
  const [computer, setComputer] = useState(false);
  const [tools, setTools] = useState<string[]>([]);
  const [task, setTask] = useState(start.task || '');
  const [file, setFile] = useState<ActFile | undefined>(() => start.draft && openDraft(start.draft));
  const [previous, setPrevious] = useState<ActFile>();
  const [restore, setRestore] = useState<ActFile>();
  const [folders, setFolders] = useState<Directory[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [filter, setFilter] = useState('');
  const [project, setProject] = useState<Project>();
  const folderName = project?.name;
  const [review, setReview] = useState<Review>();
  const [busy, setBusy] = useState('');
  const [issue, setIssue] = useState('');
  const [message, setMessage] = useState('');
  const [capture, setCapture] = useState('');
  const [description, setDescription] = useState('');
  const [canSelectFolder, setCanSelectFolder] = useState(canPick);
  const folder = folders.at(-1);
  const path = folders.map(f => f.name).join(' / ');
  const editing = !!file && !computer;
  const canStop = review?.kind === 'ai' || review?.kind === 'describe';
  const writable = !!file && (sameTarget(file) || !!folder || (canSelectFolder && !!pickers.showSaveFilePicker));
  const visible = entries.filter(f => f.name.toLowerCase().includes(filter.toLowerCase()));
  const reset = () => { setMessage(''); setIssue(''); setReview(undefined); };
  const back = () => { reset(); setFile(undefined); setPrevious(undefined); setRestore(undefined); setProject(undefined); setTask(''); };
  const leave = () => {
    if (busy) { cancellation.current?.abort(); return; }
    if (review) { reset(); return; }
    if (file?.dirty) { reset(); setReview({ kind: 'close' }); return; }
    onClose();
  };
  useEffect(() => {
    const dialog = modal.current!;
    showDialog(dialog);
    if (start.task) entry.current?.focus();
    if (desktop) void deviceAction('tools').then(setTools).catch(e => setIssue(localIssue(e)));
    return () => { cancellation.current?.abort(); dialog.close(); };
  }, [start]);
  useEffect(() => {
    const protect = (e: BeforeUnloadEvent) => { if (file?.dirty) { e.preventDefault(); e.returnValue = true; } };
    if (file?.dirty) window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [file?.dirty]);
  useEffect(() => () => { if (capture) URL.revokeObjectURL(capture); }, [capture]);
  useEffect(() => {
    if (issue || message) modal.current?.querySelector('.act-result')?.scrollIntoView({ block: 'nearest' });
  }, [issue, message]);
  const run = async (label: string, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(label); setIssue(''); setMessage('');
    try { await action(); } catch (err) { setIssue(localIssue(err)); }
    finally { cancellation.current = null; setBusy(''); }
  };
  const browse = async (next: Directory[]) => {
    const list = next.length ? await readEntries(next[next.length - 1]) : [];
    setEntries(list); setFolders(next); setFilter('');
  };
  const connect = async () => {
    if (!canSelectFolder || !pickers.showDirectoryPicker) { setIssue('To edit folders directly, use Sky AI in its own Chrome or Edge window. You can still open files and download copies here.'); return; }
    try {
      const handle = await pickers.showDirectoryPicker({ mode: 'readwrite', id: 'skyact-folder', startIn: project?.startIn });
      await browse([handle]); setTask(''); setMessage('Connected for this session. Disconnect at any time.');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'SecurityError') setCanSelectFolder(false);
      throw err;
    }
  };
  const openFile = async (input?: File) => {
    let handle: FileSystemFileHandle | undefined;
    if (!input) {
      if (!canSelectFolder || !pickers.showOpenFilePicker) { picker.current?.click(); return; }
      try { [handle] = await pickers.showOpenFilePicker({ multiple: false, id: 'skyact-open' }); }
      catch (err) { if (err instanceof DOMException && err.name === 'SecurityError') { picker.current?.click(); return; } throw err; }
      if (!handle) return;
      input = await handle.getFile();
    }
    const loaded = await openLocal(input, handle);
    if (folder) await browse([]);
    setFile(loaded); setTask(''); setPrevious(undefined); setRestore(undefined);
  };
  const openEntry = async (item: Entry) => {
    if (!folder) throw new Error('Connect the folder first, or use Open file to choose the file.');
    if (item.kind === 'directory') await browse([...folders, await folder.getDirectoryHandle(item.name) as Directory]);
    else {
      const target = await folder.getFileHandle(item.name);
      setFile(await openLocal(await target.getFile(), target)); setPrevious(undefined); setRestore(undefined);
    }
    setTask('');
  };
  const editText = (content: string) => {
    if (!file) return;
    if (content === file.text) { setMessage('The file already matches that request.'); return; }
    setPrevious(file); setFile({ ...file, text: content, dirty: true }); setMessage('Draft updated. Review it before saving.');
  };
  const command = (q: string) => void run('Preparing…', async () => {
    reset();
    const plan = planTask(q, editing ? file : undefined);
    if (plan.kind === 'device' || plan.kind === 'capture') { setReview(plan); return; }
    if (computer && file) throw new Error('You have a file open. Switch to Files to edit or close it first.');
    if (plan.kind === 'ai') {
      if (file && file.text.length > 6000) throw new Error('AI edits are limited to 6,000 characters. You can still edit this file manually.');
      setReview(plan); return;
    }
    setComputer(false);
    if (plan.kind === 'edit') editText(plan.text);
    else {
      if (file) throw new Error('Close the current file before opening a different one.');
      if (plan.kind === 'directory') setProject(plan);
      if (plan.kind === 'file') setFile(openDraft(plan.file));
      if (plan.kind === 'entry') await openEntry({ name: plan.name, kind: 'file' });
      if (plan.kind === 'open') await openFile();
      if (plan.kind === 'connect') await connect();
    }
    setTask('');
  });
  const saveFolder = () => void run('Creating folder…', async () => {
    if (!project) return;
    const name = validateName(folderName || '', true);
    if (!folder) {
      await downloadFolder(name, project.files); setMessage('ZIP download requested. Extract it to create the folder.');
    } else {
      const handle = await newDirectory(folder, name);
      let count = 0;
      try {
        for (const draft of project.files) { await commitFile(openDraft(draft), handle); count++; }
      } catch (err) {
        setProject(undefined);
        await browse([...folders, handle]);
        throw new Error(`Created ${handle.name} and saved ${count} of ${project.files.length} files. ${localIssue(err)}`);
      }
      await browse([...folders, handle]); setMessage(`Created ${handle.name} in ${folder.name}${count ? ` with ${count} ${count === 1 ? 'file' : 'files'}` : ''}.`);
    }
    setProject(undefined);
  });
  const save = (undo = false) => void run('Saving…', async () => {
    if (!file) return;
    if (!writable) { downloadFile(file); setReview(undefined); setMessage('Download requested. The original file was not changed.'); setFile({ ...file, dirty: false }); return; }
    const result = await commitFile(undo && restore ? { ...file, text: restore.initial } : file, folder);
    setRestore(!undo && sameTarget(file) ? file : undefined); setPrevious(undefined); setFile(result); setReview(undefined);
    setMessage(undo ? 'Restored the previous contents.' : `Saved ${result.name} on this computer.`);
    if (folder) await browse(folders);
  });
  const generate = (plan: Extract<Plan, { kind: 'ai' }>) => void run('Drafting…', async () => {
    if (!profile) throw new Error('Reconnect to use AI drafting.');
    const abort = new AbortController(); cancellation.current = abort;
    const content = await draftWithSky(plan, file, modes, profile, abort.signal, setBusy);
    if (abort.signal.aborted) return;
    if (file) editText(content); else setFile(openDraft({ name: plan.name, text: content, startIn: plan.startIn }));
    setTask(''); setReview(undefined); setComputer(false);
  });
  const takeScreen = () => void run('Waiting for screen…', async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('Screen capture is unavailable in this browser. Try desktop Chrome or Edge.');
    const stream = await navigator.mediaDevices.getDisplayMedia({ audio: false, video: true });
    const video = document.createElement('video');
    try {
      video.srcObject = stream; video.muted = true; await video.play();
      const canvas = document.createElement('canvas'); canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      if (!canvas.width || !canvas.height) throw new Error('No frame was available. Choose another window.');
      canvas.getContext('2d')!.drawImage(video, 0, 0);
      const image = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
      if (!image) throw new Error('The screenshot could not be created.');
      setCapture(URL.createObjectURL(image)); setDescription(''); setReview(undefined); setTask(''); setComputer(true);
    } finally { stream.getTracks().forEach(t => t.stop()); video.srcObject = null; }
  });
  const describe = () => void run('Reading screenshot…', async () => {
    const abort = new AbortController(); cancellation.current = abort;
    const img = new Image(); img.src = capture; await img.decode();
    const scale = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL('image/jpeg', .9).split(',')[1];
    const r = await api<{ caption: string; words: string }>('vision', 'POST', { image, readText: true }, abort.signal);
    setDescription([r.caption, r.words].filter(Boolean).join('\n\n') || 'No details detected.'); setReview(undefined);
  });
  const device = (tool: DeviceTool) => void run('Requesting action…', async () => {
    await deviceAction(tool); setTask(''); setReview(undefined); setMessage(`${deviceTools[tool]} · Request sent to your computer.`);
  });
  const ask = <form className="act-ask" onSubmit={e => { e.preventDefault(); if (task.trim()) command(task); }}>
    <textarea ref={entry} aria-label="Ask SkyAct" className="rr-mask" placeholder={editing ? 'Describe an edit, or try “replace hello with hi”' : computer ? 'Try “open Calculator” or “take a screenshot”' : 'What would you like SkyAct to do?'} value={task} maxLength={2400} rows={2} onChange={e => setTask(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (task.trim()) command(task); } }} />
    <div><span><ShieldCheck size={15} />Review before applying</span><button className="send-btn" disabled={!task.trim() || !!busy} aria-label="Prepare task" title="Prepare task"><ArrowUp size={19} /></button></div>
  </form>;
  const buttons = <button type="button" className="act-link" onClick={() => void run('Opening folder…', connect)}><FolderOpen size={16} />{folder ? 'Change folder' : 'Connect folder'}</button>;
  const getApp = <button className="primary-btn" onClick={() => setInstall(true)}><MonitorDown size={16} />Get desktop app</button>;
  const closeActions = <button className="secondary-btn" disabled={!!busy} onClick={reset}>Cancel</button>;
  const reviewCard = () => {
    if (!review) return null;
    switch (review.kind) {
      case 'ai': return <><h3>{file ? 'Draft an edit with Sky?' : 'Draft a new file with Sky?'}</h3><p>{file?.text ? 'Sky will receive your request and the open file’s text for this edit. ' : 'Sky will receive this instruction. '}Nothing is saved or run automatically. Don’t send sensitive information.</p><pre className="rr-mask">{review.task}</pre><div className="act-row">{closeActions}<button className="primary-btn" onClick={() => generate(review)}><Sparkles size={16} />Draft with Sky</button></div></>;
      case 'save': case 'undo': return file && <><h3>{review.kind === 'undo' ? 'Restore previous version?' : sameTarget(file) ? 'Save changes?' : writable ? 'Save this file?' : 'Download this file?'}</h3>
        <p className="rr-mask">{sameTarget(file) ? `This replaces the contents of ${file.origin!.name}.` : folder ? `New file in ${path}. Existing files won’t be overwritten.` : writable ? `Choose ${file.startIn || 'a destination'} in the save dialog.` : 'You’ll get a separate copy. No files will be overwritten.'}</p>
        {sameTarget(file) && <details className="act-original"><summary>Compare with current file</summary><pre className="rr-mask">{file.initial || '(Empty file)'}</pre></details>}
        <div className="act-file-label rr-mask"><FileText size={16} />{file.name}</div><pre className="rr-mask">{(review.kind === 'undo' ? restore?.initial : file.text) || '(Empty file)'}</pre>
        <div className="act-row">{closeActions}<button className="primary-btn" onClick={() => save(review.kind === 'undo')}>{review.kind === 'undo' ? 'Restore file' : writable ? sameTarget(file) ? 'Save changes' : 'Save file' : 'Download file'}</button></div></>;
      case 'discard': case 'close': return <><h3>Discard this draft?</h3><p>Your unsaved edits will be lost. Files already saved on your computer won’t change.</p><div className="act-row"><button className="secondary-btn" onClick={reset}>Keep editing</button><button className="delete-btn" onClick={() => review.kind === 'close' ? onClose() : back()}>Discard draft</button></div></>;
      case 'device': return <><h3>{deviceTools[review.tool]}?</h3><p>{!desktop ? 'This computer action needs Sky AI for desktop. The browser version can only work with files and screens you choose.' : tools.includes(review.tool) ? 'SkyAct will request this one action on your computer. It won’t type, click or work in the background.' : 'This action isn’t available on your system. See Computer for your supported actions.'}</p><div className="act-row">{closeActions}{desktop ? tools.includes(review.tool) && <button className="primary-btn" onClick={() => device(review.tool)}>Run action</button> : getApp}</div></>;
      case 'capture': return <><h3>Capture one screenshot?</h3><p>You choose a screen, window or tab. Sharing ends after a single frame. It stays on your device unless you choose to send it to Sky.</p><div className="act-row">{closeActions}<button className="primary-btn" onClick={takeScreen}>Choose screen</button></div></>;
      case 'describe': return <><h3>Send this screenshot to Sky?</h3><p>A reduced copy of this single image will be sent to Sky to identify objects and text. Make sure it contains no private information.</p><div className="act-row">{closeActions}<button className="primary-btn" onClick={describe}>Analyze screenshot</button></div></>;
    }
  };
  return <dialog className="modal skyact rr-block" ref={modal} aria-label="SkyAct" onCancel={e => { e.preventDefault(); leave(); }} onClick={e => { if (e.target === modal.current) leave(); }}>
    <div className="act-inner" onDrop={e => { e.preventDefault(); if (!file && !busy && !computer && !review && folderName === undefined && e.dataTransfer.files[0]) void run('Opening…', () => openFile(e.dataTransfer.files[0])); }} onDragOver={e => e.preventDefault()}>
      <header className="act-head"><span className="act-symbol"><SquareMousePointer size={24} /></span><div><h2>SkyAct</h2><p>{desktop ? 'Desktop session' : 'Browser session'}</p></div><button className="icon-btn ml-auto" aria-label="Close SkyAct" disabled={!!busy && !canStop} onClick={leave}><X size={20} /></button></header>
      <input type="file" hidden ref={picker} aria-label="Open a local file" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run('Opening…', () => openFile(f)); }} />
      <div className="act-content">
        {busy ? <div className="act-wait" role="status"><LoaderCircle className="animate-spin" size={24} />{busy}{canStop && <button className="secondary-btn" onClick={() => cancellation.current?.abort()}>Stop</button>}</div> : review ? <div className="act-review">{reviewCard()}</div> : <>
          <div className="act-toolbar">
            <div className="act-tabs"><button aria-pressed={!computer} onClick={() => { reset(); setComputer(false); }}><Folder size={16} />Files</button><button aria-pressed={computer} onClick={() => { reset(); setComputer(true); }}><Monitor size={16} />Computer</button></div>
            {!computer && !editing && folderName === undefined && (folder ? <button className="act-link" onClick={() => { reset(); void browse([]); }}>Disconnect</button> : buttons)}
          </div>
          {!editing && !computer && folderName === undefined && <>
            {ask}
            <div className="act-shortcuts">
              <button onClick={() => { reset(); setFile(openDraft({ name: 'Untitled.txt', text: '' })); setTask(''); }}><FilePlus2 size={19} />New file</button>
              <button onClick={() => void run('Opening…', () => openFile())}><FilePenLine size={19} />Open file</button>
              <button onClick={() => { reset(); setProject({ kind: 'directory', name: '', files: [] }); setTask(''); }}><FolderPlus size={19} />New folder</button>
            </div>
            {folder ? <div className="act-folder"><div className="act-row"><button className="icon-btn" aria-label="Parent folder" disabled={folders.length === 1} onClick={() => void run('Opening folder…', () => browse(folders.slice(0, -1)))}><ArrowLeft size={16} /></button><strong className="truncate rr-mask">{path}</strong><button className="icon-btn ml-auto" aria-label="Refresh folder" onClick={() => void run('Refreshing…', () => browse(folders))}><RefreshCw size={15} /></button></div>
              <input className="act-input" value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter files and folders" aria-label="Filter files and folders" />
              <div className="act-list rr-mask">{visible.map(item => <button key={item.name} onClick={() => void run('Opening…', () => openEntry(item))}>{item.kind === 'directory' ? <Folder size={17}/> : <FileText size={17}/>}<span className="truncate">{item.name}</span><ChevronRight size={15} className="ml-auto" /></button>)}{!visible.length && <p>{filter ? 'No matching files.' : 'No editable files or folders here yet.'}</p>}</div>
              <p>Showing folders and editable text files{entries.length >= 3000 ? ' (first 3,000 items)' : ''}.</p>
            </div> : <div className="act-examples">
              {prompts.length > 0 && <><h4>Try a task</h4>{prompts.slice(0, 3).map(prompt => <button key={prompt.id} onClick={() => { reset(); setTask(prompt.body.replace(/^\/act\s+/i, '')); entry.current?.focus(); }}><ArrowRight size={15}/>{prompt.title}</button>)}</>}
              <p>Open or drop a text or code file up to 1 MB. Sky only sees file contents if you approve an AI edit.</p>
            </div>}
          </>}
          {!computer && project && <form className="act-review" onSubmit={e => { e.preventDefault(); saveFolder(); }}>
            <h3>New folder</h3><label>Folder name<input className="act-input" autoFocus value={project.name} placeholder="Project files" maxLength={150} onChange={e => setProject({ ...project, name: e.target.value })} /></label>
            {project.files.map(item => <details key={item.name} className="act-original"><summary>{item.name}</summary><pre>{item.text || '(Empty file)'}</pre></details>)}
            {folder ? <p className="rr-mask">Create inside <b>{path}</b></p> : <p>Connect {project.startIn ? `your ${project.startIn} folder` : 'a parent folder'} to create it on disk, or download the new folder as a ZIP.</p>}
            <div className="act-row"><div className="mr-auto">{buttons}</div><button type="button" className="secondary-btn" onClick={back}>Cancel</button><button className="primary-btn" disabled={!project.name.trim()}>{folder ? 'Create folder' : 'Download ZIP'}</button></div>
          </form>}
          {editing && file && <div className="act-editor">
            <div className="act-row"><button className="icon-btn" title="Back to files" aria-label="Back to files" onClick={() => file.dirty ? setReview({ kind: 'discard' }) : back()}><ArrowLeft size={17} /></button>
              <input aria-label="File name" className="act-input rr-mask" value={file.name} maxLength={150} onChange={e => { setFile({ ...file, name: e.target.value, dirty: true }); setIssue(''); setMessage(''); }} />
              {previous && <button title="Undo draft edit" className="icon-btn" aria-label="Undo draft edit" onClick={() => { setFile(previous); setPrevious(undefined); reset(); }}><Undo2 size={16} /></button>}
              <button className="icon-btn" aria-label="Copy file contents" title="Copy file contents" onClick={() => void run('Copying…', async () => { await navigator.clipboard.writeText(file.text); setMessage('Contents copied.'); })}><Copy size={16}/></button>
              <button title="Download copy" className="icon-btn" aria-label="Download copy" onClick={() => void run('Downloading…', async () => { downloadFile(file); setMessage('Download requested.'); })}><Download size={17} /></button>
            </div>
            <textarea className="rr-mask" aria-label="File contents" value={file.text} placeholder="Write here or ask SkyAct to draft something below…" spellCheck={false} onChange={e => { setFile({ ...file, text: e.target.value, dirty: true }); setMessage(''); setIssue(''); }} />
            <div className="act-row">
              {/\.html?$/i.test(file.name) && file.text && <PreviewButton content={file.text} />}
              {restore && !file.dirty && <button className="act-link" onClick={() => setReview({ kind: 'undo' })}><Undo2 size={15} />Undo save</button>}
              <button className="primary-btn ml-auto" onClick={() => { reset(); try { validateName(file.name); setReview({ kind: 'save' }); } catch (e) { setIssue(localIssue(e)); } }}><Save size={15} />Review & save</button>
            </div>
            {ask}
          </div>}
          {computer && <>
            {capture ? <div className="act-screen"><img className="rr-block" src={capture} alt="Captured screen" />{description && <p className="rr-mask">{description}</p>}
              <div className="act-row"><button className="secondary-btn mr-auto" onClick={() => { setCapture(''); setDescription(''); }}>Discard</button><button className="act-link" onClick={() => setReview({ kind: 'describe' })}><Sparkles size={15}/>Ask Sky</button><button className="primary-btn" onClick={() => downloadURL(capture, 'Sky-screenshot.png')}><Download size={15}/>Save PNG</button></div></div> : <>
              {ask}
              <button className="act-screen-link" aria-label="Capture screen" onClick={() => setReview({ kind: 'capture' })}><ScanLine size={22} /><div><strong>Capture screen</strong><p>Choose one window, tab or screen.</p></div><ChevronRight className="ml-auto" size={17}/></button>
              {desktop ? <div className="act-device"><h4>Computer actions</h4><div>{(Object.keys(deviceTools) as DeviceTool[]).filter(k => tools.includes(k)).map(tool => <button key={tool} onClick={() => { reset(); setReview({ kind: 'device', tool }); }}>{tool === 'calculator' ? <Calculator size={16}/> : ['mute','quieter','louder'].includes(tool) ? <Volume2 size={16}/> : ['files','desktop','downloads','pictures','documents'].includes(tool) ? <FolderOpen size={16}/> : <MonitorCog size={16}/>}{deviceTools[tool]}</button>)}</div></div> :
                <div className="act-native"><HardDrive size={21}/><h3>Control desktop apps</h3><p>Open Calculator, launch your text editor, show Downloads or adjust volume. Each action needs your approval in the desktop app.</p>{getApp}</div>}
            </>}
          </>}
        </>}
        {message && <div className="act-result" role="status"><Check size={16}/>{message}</div>}
        {issue && <div className="act-result error" role="alert"><CircleAlert size={16}/><span>{issue} {separate && <a href="/?skyact" target="_blank" rel="noopener noreferrer">Open in new tab</a>}</span></div>}
      </div>
    </div>
    {install && <DesktopInstall onClose={() => setInstall(false)} />}
  </dialog>;
}

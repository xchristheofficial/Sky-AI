import type { Mode, Profile } from './types';
import { answer, codingTask, htmlSource } from './assistant';
import { downloadURL } from './attachments';

export type LocationHint = 'desktop' | 'documents' | 'downloads' | 'pictures';
export type FileDraft = { name: string; text: string; startIn?: LocationHint };
export type ActStart = { task?: string; draft?: FileDraft };
export type ActFile = FileDraft & { origin?: FileSystemFileHandle; initial: string; dirty: boolean };
export type Directory = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
export type Entry = { name: string; kind: FileSystemHandleKind };
export const pickers = window as Window & {
  showDirectoryPicker?: (options: { mode: string; id: string; startIn?: LocationHint }) => Promise<Directory>;
  showOpenFilePicker?: (options: { multiple: boolean; id: string }) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options: { suggestedName: string; id: string; startIn?: LocationHint }) => Promise<FileSystemFileHandle>;
};
export const canPick = () => window.self === window.top && !!pickers.showDirectoryPicker;
const usable = /\.(?:txt|md|mdx|markdown|csv|tsv|json|jsonl|html?|css|scss|xml|js|ts|jsx|tsx|mjs|py|sql|java|cpp|c|cs|h|hpp|rb|rs|php|vue|svelte|yml|yaml|tex|go|swift|kt|toml|log)$/i;
export const editable = (name: string) => usable.test(name) && !name.startsWith('.');
const bytesLimit = 1024 * 1024;
export function validateName(value: string, folder = false) {
  const name = value.trim();
  if (!name || name.length > 150 || /[<>:"/\\|?*\p{Cc}\p{Cf}]|^\.|[. ]$/u.test(name) || /^(?:con|aux|prn|nul|com\d|lpt\d)(?:\.|$)/i.test(name)) throw new Error('Enter a simple name without a path, hidden prefix or special characters.');
  if (!folder && !editable(name)) throw new Error('Use a text, document or code extension such as .txt, .md, .csv or .html.');
  return name;
}
export function localIssue(err: unknown) {
  if (err instanceof DOMException) {
    if (err.name === 'AbortError') return '';
    if (err.name === 'NotAllowedError' || err.name === 'SecurityError') return 'Access was not granted. Open Sky in its own window and select a file or folder you can edit.';
    if (err.name === 'NotFoundError') return 'This item was moved or removed. Reopen it to continue.';
    if (err.name === 'TypeMismatchError') return 'That name is already taken. Choose another name.';
  }
  return err instanceof Error ? err.message : 'The action couldn’t be completed. Please try again.';
}
async function decode(file: File) {
  if (file.size > bytesLimit) throw new Error('Choose a UTF-8 text or code file up to 1 MB.');
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()); }
  catch { throw new Error('This isn’t a readable UTF-8 text file. Try a different file.'); }
  if (text.includes('\0')) throw new Error('Binary files cannot be edited as text.');
  return text;
}
export async function openLocal(file: File, origin?: FileSystemFileHandle): Promise<ActFile> {
  if (!editable(file.name)) throw new Error('SkyAct edits text and code files. Use the chat attachment button for other formats.');
  const text = await decode(file);
  return { name: file.name, text, initial: text, dirty: false, origin };
}
export async function readEntries(folder: Directory): Promise<Entry[]> {
  const list: Entry[] = [];
  for await (const handle of folder.values()) {
    if (!handle.name.startsWith('.') && (handle.kind === 'directory' || editable(handle.name))) list.push({ name: handle.name, kind: handle.kind });
    if (list.length >= 3000) break;
  }
  return list.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, undefined, { numeric: true }));
}
async function requireFreeName(folder: Directory, name: string, directory: boolean) {
  try {
    if (directory) await folder.getDirectoryHandle(name);
    else await folder.getFileHandle(name);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotFoundError') return;
    throw err;
  }
  throw new Error('This name already exists. Open it to edit, or choose a new name.');
}
export async function newDirectory(folder: Directory, name: string) {
  name = validateName(name, true);
  await requireFreeName(folder, name, true);
  return await folder.getDirectoryHandle(name, { create: true }) as Directory;
}
export function downloadFile(file: FileDraft) {
  const name = validateName(file.name);
  const url = URL.createObjectURL(new Blob([file.text], { type: 'application/octet-stream' }));
  downloadURL(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export async function downloadFolder(folder: string, files: FileDraft[]) {
  const name = validateName(folder, true);
  const { zipSync, strToU8 } = await import('fflate');
  const contents = Object.fromEntries(files.map(file => [name + '/' + validateName(file.name), strToU8(file.text)]));
  const zip = zipSync({ [name + '/']: new Uint8Array(), ...contents });
  const url = URL.createObjectURL(new Blob([new Uint8Array(zip)], { type: 'application/zip' }));
  downloadURL(url, name + '.zip');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export function sameTarget(file: ActFile) { return !!file.origin && file.origin.name === file.name.trim(); }

// Handles come only from an OS picker or a directory granted by the user. Never
// accept a path from the model. A renamed file is a copy, not a destructive move.
export async function commitFile(file: ActFile, folder?: Directory): Promise<ActFile> {
  const name = validateName(file.name);
  if (new Blob([file.text]).size > bytesLimit) throw new Error('SkyAct can save up to 1 MB. Download a copy instead.');
  let handle: FileSystemFileHandle;
  let expected = '';
  if (sameTarget(file)) {
    handle = file.origin!;
    expected = file.initial;
  } else if (folder) {
    await requireFreeName(folder, name, false);
    handle = await folder.getFileHandle(name, { create: true });
  } else {
    if (!canPick() || !pickers.showSaveFilePicker) throw new Error('Use Download copy in this browser.');
    handle = await pickers.showSaveFilePicker({ suggestedName: name, id: 'skyact-save', startIn: file.startIn });
    validateName(handle.name);
    // A native Save As picker asks before an existing destination is selected.
    if (file.origin && await handle.isSameEntry(file.origin)) expected = file.initial;
    else if ((await handle.getFile()).size > 0) throw new Error('That file already has content. Open the original to edit it or save with a different name.');
  }
  const stream = await handle.createWritable();
  try {
    if (await decode(await handle.getFile()) !== expected) throw new Error('This file changed on disk. Your edits are still here. Download a copy or reopen the file.');
    await stream.write(file.text);
    await stream.close();
  } catch (err) {
    await stream.abort().catch(() => undefined); throw err;
  }
  return { name: handle.name, text: file.text, initial: file.text, dirty: false, origin: handle };
}

// This vocabulary is also enforced by the native host. No command line or file
// name supplied by a user or a model is ever sent to an operating system shell.
export const deviceTools = {
  calculator: 'Open Calculator', editor: 'Open text editor', browser: 'Open browser', calendar: 'Open Calendar', code: 'Open VS Code',
  settings: 'Open Settings', display: 'Display settings', sound: 'Sound settings',
  files: 'Open file manager', desktop: 'Show Desktop folder', documents: 'Open Documents', downloads: 'Open Downloads', pictures: 'Open Pictures',
  louder: 'Volume up', quieter: 'Volume down', mute: 'Toggle mute',
  play: 'Play or pause', previous: 'Previous track', next: 'Next track',
};
export type DeviceTool = keyof typeof deviceTools;
export function computerTask(q: string): DeviceTool | undefined {
  const app = q.toLowerCase().replace(/[.?!]+$/, '').replace(/^(?:open|show|launch|start|run|go to)\s+(?:(?:me|the|my|system)\s+)*/, '').replace(/ folder$/, '');
  if (/^(?:calculator|calc)$/.test(app)) return 'calculator';
  if (/^(?:editor|text editor|notepad|textedit|notes app|notes)$/.test(app)) return 'editor';
  if (/^(?:browser|web browser|internet browser)$/.test(app)) return 'browser';
  if (/^(?:vs ?code|visual studio code)$/.test(app)) return 'code';
  if (app === 'calendar') return 'calendar';
  if (/^(?:display|monitor|screen) settings$/.test(app)) return 'display';
  if (/^(?:sound|audio|volume) settings$/.test(app)) return 'sound';
  if (/^(?:settings|preferences)$/.test(app)) return 'settings';
  if (/^(?:explorer|file explorer|files|file manager|finder|home)$/.test(app)) return 'files';
  if (app === 'desktop' || app === 'documents' || app === 'downloads' || app === 'pictures') return app;
  if (/^(?:volume up|louder|turn (?:the )?volume up|(?:raise|increase|turn up) (?:the )?volume)$/.test(app)) return 'louder';
  if (/^(?:volume down|quieter|turn (?:the )?volume down|(?:lower|decrease|turn down) (?:the )?volume)$/.test(app)) return 'quieter';
  if (/^(?:toggle mute|mute|unmute)(?: (?:my |the )?(?:sound|computer|volume|audio))?$/.test(app)) return 'mute';
  if (/^(?:pause|play|resume|play or pause)(?: (?:my |the )?(?:track|music|video|song|media))?$/.test(app)) return 'play';
  if (/^(?:skip|next|previous)(?: (?:to )?(?:(?:the|this|my) )?(?:next )?(?:track|song|video|media))?$/.test(app)) return app.startsWith('previous') ? 'previous' : 'next';
}
export type Project = { kind: 'directory'; name: string; files: FileDraft[]; startIn?: LocationHint };
export type Plan = { kind: 'device'; tool: DeviceTool } | Project | { kind: 'edit'; text: string } | { kind: 'file'; file: FileDraft } | { kind: 'ai'; name: string; task: string; startIn?: LocationHint } | { kind: 'capture' } | { kind: 'open' } | { kind: 'connect' } | { kind: 'entry'; name: string };
const unquote = (s: string) => s.trim().replace(/^["“'‘`]([\s\S]*)["”'’`]$/, '$1');

function namedFile(input: string): FileDraft | undefined {
  const name = input.replace(/^(?:create|add|make|new|write)(?: me)?\s+/i, '')
    .replace(/^(?:(?:an?|the) )?(?:new )?(?:(?:text|markdown|html) )?(?:file|document|note)(?: named| called)?\s+/i, '');
  const result = name.match(/^["“'`]?([^\n:<>"“”'`/\\]+?\.[a-z0-9]{1,10})["”'`]?(?:\s*(?::|(?:that |which )?(?:says?|saying|contains?|containing|with(?: (?:the )?(?:text|contents?|words))?|reading|and (?:put|write|add))\b)\s*:?\s*([\s\S]*))?[.!]?$/i);
  if (!result) return;
  const text = /\band (?:put|write|add)\b/i.test(name) ? (result[2] || '').replace(/\s+(?:in|inside) (?:it|the file)[.!]?$/i, '') : result[2] || '';
  return { name: validateName(result[1]), text: unquote(text) };
}

function project(input: string, startIn?: LocationHint): Project {
  const parts = input.match(/^(.+?)\s+(?:with|containing|and(?: then)?(?: (?:create|make|add))?)\s+((?:(?:a|new|the) )*(?:files?\b|[\w-]+\.\w+)[\s\S]*)$/i);
  // The folder name goes to the filesystem API, so it gets the same guard as a file
  // name: no path separators, no hidden prefix, no reserved device name.
  const name = validateName(unquote(parts?.[1] || input), true);
  const files: FileDraft[] = [];
  if (parts) {
    const spec = parts[2].replace(/^(?:the )?files\s*:?\s+/i, '').replace(/\s+(?:in|inside) (?:it|the folder)$/i, '');
    const entries = spec.split(/(?:,\s*(?:and )?|\s+and\s+)(?=(?:(?:a|new) )?(?:(?:file) (?:named |called )?)?[\w-]+\.\w+\b)/i);
    if (entries.length > 12) throw new Error('Create up to 12 files at a time.');
    for (const entry of entries) {
      const f = namedFile(entry);
      if (!f) throw new Error('Include each filename and extension, for example “Create folder Trip with plan.md and budget.csv”.');
      if (files.some(item => item.name.toLowerCase() === f.name.toLowerCase())) throw new Error('Use a unique name for each new file.');
      files.push(f);
    }
  }
  return { kind: 'directory', name, files, startIn };
}

export function planTask(task: string, file?: ActFile): Plan {
  let q = task.trim().replace(/^(?:(?:please|could you|can you|would you)\s+)+/i, '');
  if (!q) throw new Error('Describe a task first.');
  const tool = computerTask(q);
  if (tool) return { kind: 'device', tool };
  if (/^(?:capture (?:my |the )?(?:screen|window|tab)|(?:take (?:a )?)?screenshot)[.!]?$/i.test(q)) return { kind: 'capture' };
  if (/^(?:open|edit|choose|select) (?:a )?(?:text )?file[.!]?$/i.test(q)) return { kind: 'open' };
  if (/^(?:open|connect|choose|select) (?:a )?(?:folder|directory)[.!]?$/i.test(q)) return { kind: 'connect' };
  const open = q.match(/^(?:open|edit) (?:the file )?(.+?\.[\w]+)[.!]?$/i);
  if (open && editable(open[1])) return { kind: 'entry', name: validateName(open[1]) };
  if (open) throw new Error('SkyAct edits text and code files, for example .txt, .md, .html or .py.');
  // Known folders are only picker hints. The OS still asks the person to
  // choose a location; text is never interpreted as an absolute path.
  let startIn: LocationHint | undefined;
  if (!file && /^(?:create|make|add|write|new)\b/i.test(q)) {
    const location = q.match(/\s+(?:in|on|to) (?:the |my )?(desktop|downloads|documents|pictures)(?: folder)?(?=[.?!]?$| (?:named|called|with|that|saying|and|containing)\b)/i);
    if (location && (!/\b(?:with|says|containing)\b/i.test(q.slice(0, location.index)) || /\b(?:folder|directory)\b.*\.\w+$/i.test(q.slice(0, location.index)))) {
      startIn = location[1].toLowerCase() as LocationHint;
      q = q.replace(location[0], '');
    }
  }
  const folder = q.match(/^(?:(?:create|make|add|set up)\s+)?(?:(?:a|new|the|project) )*(?:folder|directory)\b(?: (?:named|called))?\s*:?\s*([\s\S]*?)\s*[.!]?$/i);
  if (folder) return project(folder[1], startIn);
  if (file) {
    const change = q.match(/^(?:find and )?(?:replace(?: all)?|change)\s+(.+?)\s+(?:with|to)\s+([\s\S]+)$/i);
    if (change) {
      const old = unquote(change[1]);
      if (!old || !file.text.includes(old)) throw new Error('That text wasn’t found. Check the spelling and capitalization.');
      const parts = file.text.split(old), replacement = unquote(change[2]);
      if (file.text.length + (parts.length - 1) * (replacement.length - old.length) > bytesLimit) throw new Error('The replacement would exceed the 1 MB editor limit.');
      return { kind: 'edit', text: parts.join(replacement) };
    }
    const add = q.match(/^(append|prepend|add a line)\s*:?\s+([\s\S]+)$/i);
    if (add) return { kind: 'edit', text: (add[1].toLowerCase() === 'prepend' ? [unquote(add[2]), file.text] : [file.text, unquote(add[2])]).filter(Boolean).join('\n') };
    if (/^(?:sort lines|alphabetize)(?: alphabetically)?[.!]?$/i.test(q)) return { kind: 'edit', text: file.text.split('\n').sort((a,b) => a.localeCompare(b)).join('\n') };
    if (/^(?:deduplicate|remove duplicate lines)[.!]?$/i.test(q)) return { kind: 'edit', text: [...new Set(file.text.split('\n'))].join('\n') };
    if (/^(?:make |convert to )?(?:uppercase|lowercase)[.!]?$/i.test(q)) return { kind: 'edit', text: /upper/i.test(q) ? file.text.toUpperCase() : file.text.toLowerCase() };
  }
  const create = /^(?:create|add|make|new|write) /i.test(q) ? namedFile(q) : undefined;
  if (create) return { kind: 'file', file: { ...create, startIn } };
  const plain = q.match(/^(?:create|make|add|start|write) (?:a )?(?:new )?(?:text |txt )?(?:file|note|document)(?: (?:called|named) (.{1,100}?))?(?: (?:that says|containing|with the text|with the words|saying)\s*:?\s*([\s\S]+))?[.!]?$/i);
  if (plain) return { kind: 'file', file: { name: plain[1] ? validateName(unquote(plain[1]) + '.txt') : 'Untitled.txt', text: unquote(plain[2] || ''), startIn } };
  if (/^(?:open|launch|start|run|execute|delete|erase|remove|move|rename|install|uninstall|send|email|click|type into|shut down|restart|turn off|turn on|control|change my|change the system)\b/i.test(q)) throw new Error('This isn’t a supported computer action. Choose one from Computer, or open a file to edit it.');
  const extension = /\b(?:website|web ?page|html|landing page|web ?app)\b/i.test(q) ? 'html' : /\bpython\b/i.test(q) ? 'py' : /\bjavascript\b/i.test(q) ? 'js' : /\bcsv\b/i.test(q) ? 'csv' : 'md';
  return { kind: 'ai', task: q, name: file?.name || (extension === 'html' ? 'index.html' : 'Draft.' + extension), startIn };
}

export function draftFromAnswer(response: string): FileDraft {
  const fenced = response.match(/```([\w+#.-]*)\s*\n([\s\S]*?)\n?```/);
  if (!fenced && !htmlSource(response)) return { name: 'Sky response.md', text: response };
  const text = fenced?.[2] ?? response;
  const lang = fenced?.[1]?.toLowerCase() || '';
  const extension = ({ javascript: 'js', typescript: 'ts', python: 'py', markdown: 'md', ruby: 'rb', rust: 'rs', 'c++': 'cpp' } as Record<string, string>)[lang] || lang;
  const name = lang === 'html' || htmlSource(text) ? 'index.html' : editable('main.' + extension) ? 'main.' + extension : 'Snippet.txt';
  return { name, text };
}

export async function draftWithSky(plan: Extract<Plan, { kind: 'ai' }>, file: ActFile | undefined, modes: Mode[], profile: Profile, signal: AbortSignal, update: (s: string) => void) {
  const coding = codingTask([{ role: 'user', text: plan.task }]) || /\.(?:html?|py|css|js|ts|tsx|jsx|go|java|rs|cpp|sql)$/i.test(plan.name);
  const mode = modes.find(m => m.key === (coding ? 'code' : 'auto'));
  if (!mode) throw new Error('Reconnect to Sky AI to draft content.');
  const ext = validateName(plan.name).split('.').at(-1);
  if (file && file.text.length > (coding ? 6000 : 1800)) throw new Error('This file is too long for a complete AI rewrite. Use local replacements or edit a shorter file.');
  const instructions = coding ? 'Only return the full, working code as one fenced block. No commentary.'
    : file?.text ? 'You are a copy editor. Follow the edit and keep the rest unchanged. No preface or comments.'
    : 'Produce only the requested content, with no commentary or explanations. Follow length limits exactly.';
  const text = coding ? `${plan.task}\nReturn the complete ${ext} code only.` : file?.text
    ? `Revise the text below. Return only the revised text.\n\n${file.text}\n\nEdit: ${plan.task}` : plan.task;
  const document = coding && file?.text ? { name: `Selected file.${ext}`, text: file.text } : undefined;
  const result = await answer([{ role: 'user', text, document }], mode, { ...profile, instructions }, signal, update, () => undefined);
  if (signal.aborted) throw signal.reason;
  if (!result.trim()) throw new Error('Sky returned no draft. Try a more specific request.');
  const code = coding && result.match(/```[\w+#.-]*\n([\s\S]*?)\n?```/);
  return code ? code[1] : result.trim().replace(/^```[^\n]*\n([\s\S]*?)\n?```$/, '$1');
}

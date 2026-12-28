import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Download, LoaderCircle, PenLine, Play, X } from 'lucide-react';
import 'highlight.js/styles/github-dark.css';
import { PreviewButton } from './ChatTools';
import { CopyButton } from './CopyButton';
import { downloadURL } from '../lib/attachments';
import type { Notify, Source } from '../lib/types';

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

export default memo(function Answer({ text, notify, pending, sources }: { text: string; notify: Notify; pending: boolean; sources?: Source[] }) {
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

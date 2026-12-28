import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, ExternalLink, Eye, File, FileText, Globe2, LoaderCircle, Monitor, RotateCw, Smartphone, X } from 'lucide-react';
import { attachmentBlob, downloadURL, isPicture, sizeText } from '../lib/attachments';
import { showDialog } from '../lib/dialog';
import type { Attachment, Notify, Source } from '../lib/types';

// Preview only explicitly opened snippets in an opaque origin. No same-origin,
// popup, form, network, camera, microphone or storage privileges are granted.
export function PreviewButton({ content, compact = false }: { content: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [revision, setRevision] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const start = () => { setOpen(true); showDialog(dialog.current); };
  const end = () => { dialog.current?.close(); setOpen(false); };
  const documentText = `<!doctype html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; media-src data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'; connect-src 'none'"><meta name="viewport" content="width=device-width, initial-scale=1">` + content.replace(/<!doctype html>/i, '');
  return <>
    <button className={compact ? 'copy-code preview-button' : 'open-html'} aria-label="Preview HTML" title="Preview HTML" onClick={start}><Eye size={15} />{compact ? 'Preview' : 'Preview HTML'}</button>
    <dialog ref={dialog} aria-label="HTML preview" className="modal preview-modal" onClose={() => setOpen(false)} onClick={e => { if (e.target === dialog.current) end(); }}>
      {open && <div className="preview-body">
        <header className="dialog-head"><h2>HTML preview</h2><div className="flex items-center gap-1">
          <button className="icon-btn" title="Desktop width" aria-label="Desktop width" aria-pressed={!mobile} onClick={() => setMobile(false)}><Monitor size={17} /></button>
          <button className="icon-btn" title="Phone width" aria-label="Phone width" aria-pressed={mobile} onClick={() => setMobile(true)}><Smartphone size={17} /></button>
          <button className="icon-btn" title="Reload preview" aria-label="Reload preview" onClick={() => setRevision(v => v + 1)}><RotateCw size={16} /></button>
          <button className="icon-btn" aria-label="Close preview" onClick={end}><X size={19} /></button>
        </div></header>
        <div className="preview-canvas"><iframe key={revision} className={mobile ? 'narrow' : ''} title="Rendered HTML" sandbox="allow-scripts" referrerPolicy="no-referrer" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'" srcDoc={documentText} /></div>
        <p>Isolated preview · Inline CSS and JavaScript only. External resources are blocked.</p>
      </div>}
    </dialog>
  </>;
}

export function FileChip({ file, remove, notify }: { file: Attachment; remove?: () => void; notify: Notify }) {
  const [src, setSrc] = useState('');
  const [busy, setBusy] = useState(false);
  const picture = isPicture(file);
  useEffect(() => {
    if (!picture) return;
    let url = '';
    const abort = new AbortController();
    attachmentBlob(file, abort.signal).then(blob => {
      if (abort.signal.aborted) return;
      url = URL.createObjectURL(blob); setSrc(url);
    }).catch(() => { if (!abort.signal.aborted) setSrc(''); });
    return () => { abort.abort(); if (url) URL.revokeObjectURL(url); };
  }, [file, picture]);
  const download = async () => {
    if (src) return downloadURL(src, file.name);
    setBusy(true);
    try {
      const url = URL.createObjectURL(await attachmentBlob(file));
      downloadURL(url, file.name);
      setTimeout(() => URL.revokeObjectURL(url), 45000);
    } catch { notify('Unable to download this file. Try again.', true); }
    finally { setBusy(false); }
  };
  const unreadable = remove ? !file.extracted && !picture : file.readable === false;
  return <div className="attached-file flex items-center gap-2" title={unreadable ? 'Only the file name, type and size are readable' : file.name}>
    {src ? <img className="size-10 rounded-lg object-cover" src={src} alt={file.name} /> : unreadable ? <File size={19} /> : <FileText size={19} />}
    <div className="min-w-0"><div className="truncate">{file.name}</div><small>{sizeText(file.size)}{unreadable && ' · Attachment only'}</small></div>
    {remove ? <button className="icon-btn" aria-label={'Remove ' + file.name} onClick={remove}><X size={15} /></button> : <button className="icon-btn" title="Download original" disabled={busy} aria-label={'Download ' + file.name} onClick={download}>{busy ? <LoaderCircle size={15} className="animate-spin" /> : <Download size={15} />}</button>}
  </div>;
}

export function SourceList({ sources }: { sources: Source[] }) {
  const [show, setShow] = useState(false);
  const shown = sources.slice(0, show ? sources.length : 2);
  return <div className="web-sources">
    <button aria-expanded={show} onClick={() => setShow(!show)}><Globe2 size={15} />Web sources · {sources.length}<ChevronDown className={show ? 'rotate-180' : ''} size={15} /></button>
    <div className={`source-links${show ? ' expanded' : ''}`}>
      {shown.map((item, i) => <a href={item.url} key={item.url} rel="noopener noreferrer" target="_blank">
        <small><span>{i + 1}</span>{new URL(item.url).hostname.replace(/^www\./, '')}<ExternalLink size={13} /></small>
        <strong>{item.title}</strong>
        {show && <p>{item.snippet}</p>}
      </a>)}
    </div>
  </div>;
}

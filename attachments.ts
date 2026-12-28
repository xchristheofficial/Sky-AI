import { api } from './api';
import type { Attachment, DocumentText } from './types';

export const isPicture = (file: Pick<Attachment, 'name' | 'type'>) => /image\/(?:png|jpeg|webp|gif|avif|bmp)$/i.test(file.type) || /\.(?:jpe?g|png|webp|gif|avif|bmp)$/i.test(file.name);
export const sizeText = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
export function downloadURL(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
export async function attachmentBlob(file: Attachment, signal?: AbortSignal): Promise<Blob> {
  if (file.raw) return file.raw;
  const { url } = await api<{ url: string }>('attachments?id=' + encodeURIComponent(file.id || ''), 'GET', undefined, signal);
  const r = await fetch(url, { signal, cache: 'no-store' });
  if (!r.ok) throw new Error('Attachment unavailable.');
  const blob = await r.blob();
  if (blob.size !== file.size) throw new Error('File download is incomplete.');
  return blob.slice(0, blob.size, isPicture(file) ? file.type : 'application/octet-stream');
}

async function office(file: File) {
  const { unzipSync } = await import('fflate');
  let room = 10000000;
  const extracted = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: item => {
    if (!/^(word\/document|ppt\/slides\/slide\d+|xl\/(?:sharedStrings|worksheets\/sheet\d+)|content)\.xml$/i.test(item.name)) return false;
    room -= item.originalSize;
    return room >= 0;
  } });
  const parse = (bytes: Uint8Array) => new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
  const strings = extracted['xl/sharedStrings.xml'];
  const shared = strings ? Array.from(parse(strings).getElementsByTagName('si'), el => el.textContent) : [];
  return Object.entries(extracted).filter(([key]) => !key.includes('sharedStrings')).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).map(([key, bytes]) => {
    const xml = parse(bytes);
    if (key.startsWith('xl/')) return Array.from(xml.getElementsByTagName('row'), row => Array.from(row.getElementsByTagName('c'), cell => cell.getAttribute('t') === 's' ? shared[Number(cell.textContent)] : cell.textContent).join('\t')).join('\n');
    return Array.from(xml.getElementsByTagNameNS('*', 'p'), el => el.textContent).join('\n');
  }).join('\n');
}

async function readText(file: File) {
  if (isPicture(file)) return '';
  if (/\.pdf$/i.test(file.name)) {
    const pdf = await import('pdfjs-dist');
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdf.GlobalWorkerOptions.workerSrc = worker.default;
    const doc = await pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, useWorkerFetch: false }).promise;
    let text = '';
    try {
      for (let i = 1; i <= Math.min(150, doc.numPages) && text.length < 50000; i++) {
        const content = await (await doc.getPage(i)).getTextContent();
        text += content.items.map(item => 'str' in item ? item.str : '').join(' ') + '\n';
      }
    } finally { await doc.destroy(); }
    return text;
  }
  if (/\.(?:docx|xlsx|pptx|odt|ods|odp)$/i.test(file.name)) return office(file);
  const bytes = new Uint8Array(await file.slice(0, 210000).arrayBuffer());
  const utf16 = bytes[0] === 255 && bytes[1] === 254;
  if (!utf16 && bytes.subarray(0, 2048).includes(0)) return '';
  const content = new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(bytes, { stream: bytes.length < file.size });
  return /[\uFFFD]{2,}/.test(content.slice(0, 1500)) ? '' : content;
}

export function groupFiles(files: Attachment[]): DocumentText | undefined {
  if (!files.length) return;
  return { name: files[0].name, files, text: files.map(f => f.extracted || '').join('\n').trim().slice(0, 50000) };
}
export async function stageFiles(incoming: File[], current: Attachment[] = []) {
  if (current.length + incoming.length > 5) throw new Error('Attach up to five files per message.');
  const next = [...current];
  for (const raw of incoming) {
    if (raw.size > 25 * 1024 * 1024) throw new Error(`${raw.name} exceeds 25 MB. Choose a smaller file.`);
    const extracted = (await readText(raw).catch(() => '')).replaceAll('\0', '').trim().slice(0, 50000);
    next.push({ name: raw.name.slice(0, 512), type: raw.type, size: raw.size, raw, extracted });
  }
  return groupFiles(next);
}

async function base64(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

async function store(file: File, signal: AbortSignal) {
  const bytes = file.size > 2500000 ? undefined : await base64(file);
  const result = await api<{ id: string; put?: string }>('attachments', 'POST', { size: file.size, bytes }, signal);
  if (result.put) {
    const r = await fetch(result.put, { method: 'PUT', body: file, headers: { 'Content-Type': 'application/octet-stream' }, signal });
    if (!r.ok) throw new Error(`Couldn’t upload ${file.name}. Please retry.`);
  }
  await api('attachments?id=' + result.id, 'GET', undefined, signal);
  return result.id;
}

async function describe(file: File, question: string, signal: AbortSignal) {
  const bitmap = await createImageBitmap(file);
  const ratio = Math.min(1, 850 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const dimensions = `${bitmap.width} × ${bitmap.height}`;
  bitmap.close();
  const readText = /\b(?:text|read|extract|transcribe|ocr|sign|says?|written|screenshot|document|words)\b/i.test(question);
  const image = canvas.toDataURL('image/jpeg', .91).split(',')[1];
  const { caption, words } = await api<{ caption: string; words: string }>('vision', 'POST', { image, readText }, signal);
  return `Image ${dimensions}. Automatic description (may contain mistakes): ${caption}${words ? '\nDetected text (OCR): ' + words : ''}`;
}

export async function prepareFiles(draft: DocumentText, temporary: boolean, question: string, status: (s: string) => void, signal: AbortSignal) {
  const files = draft.files ?? [];
  const result: Attachment[] = [];
  const sections: string[] = [];
  for (const file of files) {
    const { raw, name, type, size } = file;
    if (!raw) throw new Error('Reattach your original files before sending.');
    let extracted = file.extracted || '';
    if (isPicture(file)) {
      status(`Analyzing ${name}`);
      try { extracted = await describe(raw, question, signal); }
      catch { if (signal.aborted) throw signal.reason; }
    }
    if (!temporary) status(`Uploading ${name}`);
    const id = temporary ? undefined : await store(raw, signal);
    const readable = Boolean(extracted);
    sections.push((files.length > 1 ? `[${name}]\n` : '') + (extracted || `Only metadata available for ${name}: ${type || 'binary file'}, ${size} bytes. Its contents could not be read.`).slice(0, Math.floor(49500 / files.length)));
    result.push({ id, name, type, size, readable, raw });
  }
  return { name: draft.name, files: result, text: sections.join('\n\n').slice(0, 50000) };
}

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { Notify } from '../lib/types';

export function CopyButton({ text, notify, code = false }: { text: string; notify: Notify; code?: boolean }) {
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

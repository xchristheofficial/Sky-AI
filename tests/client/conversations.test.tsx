// End-to-end in jsdom: mount the real conversation shell and wait for the lazy
// answer chunk. This is what proves the split did not leave a blank reply behind.
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Conversations } from '../../src/components/Conversations';
import type { Turn } from '../../src/lib/types';

let root: Root | undefined;
let host: HTMLDivElement | undefined;

// The answer renderer is a dynamic import: let it resolve and re-render.
const flush = () => act(async () => {
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
});

async function mount(turns: Turn[], generating = false) {
  // Resolve the lazy chunk first: React retries a suspended tree in a microtask, and
  // a promise that is already settled makes that retry part of the same flush.
  await import('../../src/components/AnswerBody');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<Conversations
      turns={turns} generating={generating} status="Thinking" error="" onRetry={() => {}}
      onEdit={() => {}} notify={() => {}} pendingSources={[]} onSkyAct={() => {}}
    />);
  });
  await flush();
  await flush();
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
});

describe('Conversations', () => {
  it('renders an answer as markdown once the lazy renderer arrives', async () => {
    const host = await mount([
      { role: 'user', text: 'What is the capital of Kenya?' },
      { role: 'assistant', text: 'The capital is **Nairobi**.\n\n- largest city\n- capital' },
    ]);
    expect(host.querySelector('.user-bubble')?.textContent).toContain('capital of Kenya');
    expect(host.querySelector('.sky-turn strong')?.textContent).toBe('Nairobi');
    expect(host.querySelectorAll('.sky-turn li')).toHaveLength(2);
  });

  it('still renders a reply that is only plain text', async () => {
    const host = await mount([{ role: 'assistant', text: 'Hello.' }]);
    expect(host.textContent).toContain('Hello.');
  });

  it('shows the pending indicator while a reply is generating', async () => {
    const host = await mount([{ role: 'user', text: 'Hi' }], true);
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Thinking');
  });

  it('offers a retry when a response was interrupted', async () => {
    const host = await mount([{ role: 'user', text: 'Hi' }], false);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('interrupted');
  });
});

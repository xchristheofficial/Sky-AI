// If the answer chunk cannot load (offline, blocked, stale hash after a deploy), the
// reply must degrade to plain text instead of unmounting the conversation.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import LazyBoundary from '../../src/components/LazyBoundary';

let root: Root | undefined;
let host: HTMLDivElement | undefined;

const Boom = (): never => {
  throw new Error('Failed to fetch dynamically imported module');
};

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.restoreAllMocks();
  root = undefined;
  host = undefined;
});

describe('LazyBoundary', () => {
  it('renders its fallback when a child throws', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(<LazyBoundary fallback={<p>plain text</p>}><Boom /></LazyBoundary>);
    });
    expect(host.textContent).toBe('plain text');
    expect(console.warn).toHaveBeenCalled();
  });

  it('renders children untouched while nothing failed', async () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(<LazyBoundary fallback={<p>plain text</p>}><p>markdown</p></LazyBoundary>);
    });
    expect(host.textContent).toBe('markdown');
  });
});

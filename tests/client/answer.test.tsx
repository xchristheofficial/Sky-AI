// The answer renderer is a lazy chunk now (react-markdown + remark-gfm left the entry
// bundle). These tests render it directly, so a broken default export or a lost
// markdown renderer fails here instead of showing a blank reply.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import AnswerBody from '../../src/components/AnswerBody';
import type { Notify } from '../../src/lib/types';

const noop: Notify = () => {};

const render = (text: string, sources?: { title: string; url: string; snippet: string }[]) =>
  renderToStaticMarkup(<AnswerBody text={text} sources={sources} notify={noop} pending={false} />);

describe('AnswerBody', () => {
  it('renders headings, emphasis and lists as markup', () => {
    const html = render('## Plan\n\nSome **bold** text.\n\n- one\n- two');
    expect(html).toContain('<h2>Plan</h2>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<li>one</li>');
  });

  it('wraps tables and code blocks for the CSS', () => {
    const html = render('| a | b |\n| - | - |\n| 1 | 2 |\n\n```python\nprint(1)\n```');
    expect(html).toContain('class="table-wrapper"');
    expect(html).toContain('class="code-wrapper"');
    expect(html).toContain('python');
  });

  it('turns a bare [1] into a citation only when the source exists', () => {
    const sources = [{ title: 'Example', url: 'https://example.com', snippet: 's' }];
    expect(render('Fact.[1]', sources)).toContain('source-citation');
    expect(render('Fact.[2]', sources)).not.toContain('source-citation');
  });

  it('defuses links the server did not supply', () => {
    const sources = [{ title: 'Example', url: 'https://example.com', snippet: 's' }];
    // No href survives when a reply tries to invent a destination while sources exist.
    expect(render('[click](https://evil.example)', sources)).not.toContain('href="https://evil.example"');
    expect(render('[click](https://example.com)', sources)).toContain('href="https://example.com"');
  });

  it('renders a raw HTML reply through the code block', () => {
    const html = render('<!doctype html>\n<html><body>hi</body></html>');
    expect(html).toContain('code-wrapper');
    expect(html).toContain('html');
  });

  it('keeps image markup from injecting a remote image', () => {
    expect(render('![alt text](https://tracker.example/p.gif)')).toContain('alt text');
    expect(render('![alt text](https://tracker.example/p.gif)')).not.toContain('<img');
  });
});

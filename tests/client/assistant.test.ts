// src/lib/assistant.ts decides what Sky asks for: the title a chat gets, whether a
// message is an image request, whether it is a coding task, and what to search for.
// All of it is regex work with no tests until now.
import { describe, expect, it } from 'vitest';
import { codingTask, htmlSource, imagePrompt, makeTitle, searchQuery } from '../../src/lib/assistant';
import type { Turn } from '../../src/lib/types';

const user = (text: string, extra: Partial<Turn> = {}): Turn => ({ role: 'user', text, ...extra });

describe('makeTitle', () => {
  it('turns a question into a heading', () => {
    // The leading question words are dropped: a sidebar row reads better as a label.
    expect(makeTitle(user('What is the capital of Kenya?'))).toBe('Capital of Kenya');
  });

  it('strips greetings and request padding, including trailing "to me"', () => {
    expect(makeTitle(user('Hey Sky, can you explain photosynthesis to me?'))).toBe('Photosynthesis');
    expect(makeTitle(user('Please write a poem about the sea'))).toBe('Poem about the sea');
    expect(makeTitle(user('Explain the water cycle for me'))).toBe('Water cycle');
  });

  it('drops trailing clauses and punctuation', () => {
    expect(makeTitle(user('How do I center a div in CSS? Please be brief.'))).toBe('Center a div in CSS');
  });

  it('names an image by its prompt', () => {
    expect(makeTitle(user('/image a lighthouse at sunset, watercolor'))).toBe('Lighthouse at sunset, watercolor');
  });

  it('titles a document review by the file', () => {
    expect(makeTitle(user('Summarize this document', { document: { name: 'report.pdf', text: 'x' } })))
      .toBe('report.pdf · Review');
  });

  it('titles pasted HTML by its <title>', () => {
    expect(makeTitle(user('<html><head><title>Pricing</title></head><body></body></html>')))
      .toBe('Pricing');
  });

  it('never returns an empty title', () => {
    expect(makeTitle(user('   '))).toBe('Code review');
  });

  it('capitalises and caps the heading', () => {
    const title = makeTitle(user('compare the administrative procedures of several european countries in detail'));
    expect(title.length).toBeLessThanOrEqual(55);
    expect(title.charAt(0)).toBe(title.charAt(0).toUpperCase());
  });
});

describe('imagePrompt', () => {
  it('reads the explicit command', () => {
    expect(imagePrompt('/image a red fox in snow')).toBe('a red fox in snow');
    expect(imagePrompt('/draw a map of Kenya')).toBe('a map of Kenya');
  });

  it('reads a natural request', () => {
    expect(imagePrompt('draw a cat wearing a hat')).toBe('a cat wearing a hat');
    expect(imagePrompt('create an image of a mountain lake')).toBe('a mountain lake');
    const styled = imagePrompt('generate a watercolor illustration of a harbour')!;
    expect(styled).toContain('harbour');
    expect(styled).toContain('watercolor');
  });

  it('does not hijack code or prose asks', () => {
    expect(imagePrompt('write a python script that renames files')).toBeNull();
    expect(imagePrompt('build me a landing page in html')).toBeNull();
    expect(imagePrompt('draw a conclusion from this table')).toBeNull();
  });

  it('continues from the previous image', () => {
    const previous = user('/image a lighthouse at dusk', { image: 'data:image/png;base64,AAAA' });
    expect(imagePrompt('make it blue', previous)).toMatch(/blue.*lighthouse/);
  });

  it('does not continue a text-only turn', () => {
    expect(imagePrompt('make it blue', user('/image a lighthouse at dusk'))).toBeNull();
  });
});

describe('codingTask', () => {
  it('detects code requests', () => {
    expect(codingTask([user('write a python script to rename files')])).toBe(true);
    expect(codingTask([user('build me a calculator web app')])).toBe(true);
    expect(codingTask([user('/code reverse a string')])).toBe(true);
    expect(codingTask([user('fix this', { })], )).toBe(false);
  });

  it('treats a code attachment as a coding task', () => {
    expect(codingTask([user('why does this fail?', { document: { name: 'main.py', text: 'x' } })])).toBe(true);
  });

  it('leaves ordinary questions alone', () => {
    expect(codingTask([user('What is the capital of Kenya?')])).toBe(false);
    expect(codingTask([user('Summarise this paragraph for me')])).toBe(false);
  });
});

describe('htmlSource', () => {
  it('accepts a document to preview', () => {
    expect(htmlSource('<div class="a">hi</div>')).toBe('<div class="a">hi</div>');
    expect(htmlSource('```html\n<p>hi</p>\n```')).toBe('<p>hi</p>');
  });

  it('rejects text that merely mentions a tag', () => {
    expect(htmlSource('Explain what <div> does')).toBe('');
    expect(htmlSource('hello')).toBe('');
  });
});

describe('searchQuery', () => {
  it('sends only the question when nothing was searched before', () => {
    // Chat history and attachments must never leak to a search provider.
    const query = searchQuery([
      user('Who is the president of Kenya?'),
      { role: 'assistant', text: 'William Ruto.' },
      user('And how old is he?'),
    ]);
    expect(query).toBe('And how old is he?');
  });

  it('resolves a pronoun against the previous search result', () => {
    const previous = user('Who is the president of Kenya?', { search: true });
    const response: Turn = { role: 'assistant', text: '**William Ruto** is the president.', sources: [{ title: 't', url: 'https://example.com', snippet: 's' }] };
    expect(searchQuery([previous, response, user('And how old is he?')])).toBe('And how old is William Ruto?');
  });

  it('carries a weather follow-up over with the new day', () => {
    const previous = user('weather in Mombasa today', { search: true });
    const response: Turn = { role: 'assistant', text: 'Warm.', sources: [{ title: 't', url: 'https://example.com', snippet: 's' }] };
    expect(searchQuery([previous, response, user('tomorrow')])).toBe('weather in Mombasa tomorrow');
  });

  it('never returns an empty query', () => {
    expect(searchQuery([user('latest news')]).length).toBeGreaterThan(0);
  });
});

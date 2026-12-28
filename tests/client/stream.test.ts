// The streamed answer path end to end: a mocked server writes newline-delimited packets
// and the client turns them into what the transcript shows. This is where the opener
// strip, the loop cut and the repaint throttle meet, so it is tested as one flow.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestSky } from '../../src/lib/api';
import { answer } from '../../src/lib/assistant';
import type { Mode, Profile, Turn } from '../../src/lib/types';

vi.mock('../../src/lib/api', () => ({ requestSky: vi.fn() }));

const mode: Mode = { key: 'auto', name: 'Auto', description: '', temperature: 0.3, tokens: 400, instruction: 'Answer.' };
const profile: Profile = { name: 'Guest user', theme: 'light', mode: 'auto', instructions: '' };
const turns: Turn[] = [{ role: 'user', text: 'Explain the water cycle in two sentences.' }];

const streamed = (pieces: string[]) => {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const piece of pieces) controller.enqueue(encoder.encode(JSON.stringify({ piece }) + '\n'));
      controller.enqueue(encoder.encode(JSON.stringify({ done: true }) + '\n'));
      controller.close();
    },
  });
};

const run = async (pieces: string[]) => {
  (requestSky as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, body: streamed(pieces) });
  const seen: string[] = [];
  const text = await answer(turns, mode, profile, new AbortController().signal, () => {}, piece => seen.push(piece));
  return { text, seen };
};

beforeEach(() => vi.clearAllMocks());

describe('streamed answers', () => {
  it('drops the stock opener before it reaches the screen', async () => {
    const { text, seen } = await run(['Certainly', '! Here is how rain forms: ', 'water evaporates, then condenses.']);
    expect(text).toBe('Here is how rain forms: water evaporates, then condenses.');
    expect(seen.every(piece => !piece.startsWith('Certainly'))).toBe(true);
  });

  it('stops advancing when the model loops, and still paints the end', async () => {
    const line = 'Water evaporates and rises, then cools into droplets that fall as rain. ';
    const { text, seen } = await run([line, line, line, line]);
    expect(text).toBe(line.trimEnd());
    expect(seen.at(-1)).toBe(text);
  });

  it('paints far less often than pieces arrive, and ends on the final text', async () => {
    const pieces = Array.from({ length: 200 }, (_, i) => `word${i} `);
    const { text, seen } = await run(pieces);
    expect(seen.length).toBeLessThan(10);
    expect(seen.at(-1)).toBe(text);
  });
});

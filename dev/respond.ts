// `POST /api/response`, for development: the reference layer answers, the model does not.
//
// A checkout has no model binary and no Supabase, so the real handler cannot stream a token.
// It would answer 503 and the app would show "Sky's server is busy" for every question. What
// this dev route does instead is exactly what the real one does *before* the model: ask
// `knowledgeFor` and stream the packed answer when there is one. Otherwise it writes the same
// fallback the production handler writes when inference fails, so the preview shows what a
// person sees in that case instead of a blank bubble.
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { DevRequest, DevResponse } from './workspace.js';

type ReferenceReply = { answer?: string; label?: string; link?: string; context?: string } | undefined
type KnowledgeFor = (db: unknown, turns: unknown[], now: Date, zone: string) => Promise<ReferenceReply>
type FallbackAnswer = (input: { reason?: string; reference?: ReferenceReply; question?: string }) => { answer: string; label: string }

// The server modules are plain JavaScript, checked by their own 270 tests. They are loaded by
// path rather than imported, so this dev-only file does not drag the whole server through
// `tsc -b` to borrow two functions.
// Absolute, because the config is bundled into node_modules/.vite-temp: a relative specifier
// would resolve from there. `npm run dev` always starts in the project root.
const here = (file: string) => pathToFileURL(join(process.cwd(), 'server', file)).href

async function pack() {
  const knowledge = (await import(here('knowledge.js'))) as { knowledgeFor: KnowledgeFor }
  const fallback = (await import(here('fallback.js'))) as { fallbackAnswer: FallbackAnswer }
  return { knowledgeFor: knowledge.knowledgeFor, fallbackAnswer: fallback.fallbackAnswer }
}

type Turn = { role: 'user' | 'assistant'; text: string; context?: string };

const open = (res: DevResponse) => {
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, no-transform');
  res.status(200);
};

export async function devRespond(request: DevRequest, res: DevResponse) {
  const write = (value: unknown) => (res as unknown as { write(chunk: string): boolean }).write(JSON.stringify(value) + '\n');
  const body = (request.body ?? {}) as { turns?: Turn[]; style?: string; zone?: string; voice?: boolean };
  const turns = Array.isArray(body.turns) ? body.turns.filter(turn => turn && typeof turn.text === 'string') : [];
  if (!turns.length || turns.at(-1)?.role !== 'user') return res.status(400).json({ error: 'Invalid message' });
  open(res);
  const question = String(turns.at(-1)?.text ?? '').trim();

  const { knowledgeFor, fallbackAnswer } = await pack();
  let reference;
  try {
    reference = await knowledgeFor(null, turns, new Date(), String(body.zone ?? ''));
  } catch { /* the pack is optional in development, as it is in production */ }

  if (reference?.answer) {
    const source = reference.link && !body.voice ? `\n\n[${reference.label}](${reference.link})` : '';
    write({ piece: (body.voice ? reference.answer.replaceAll('**', '') : reference.answer) + source });
    write({ done: true });
    return (res as unknown as { end(): unknown }).end();
  }

  // No model here, so say what the deployment would say when the model cannot answer.
  const reply = fallbackAnswer({ reason: 'model', reference, question });
  write({ piece: reply.answer, fallback: reply.label });
  write({ done: true });
  return (res as unknown as { end(): unknown }).end();
}

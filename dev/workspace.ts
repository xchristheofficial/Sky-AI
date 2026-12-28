// A workspace that lives on disk, for development.
//
// The real routes read and write Supabase, which a checkout cannot reach: without this, the
// app opens, asks POST /api/workspace for a guest workspace, gets a 503 and shows "Sky
// couldn't connect to your workspace" — a preview that cannot be used. These handlers keep
// the same shapes and the same refusals, and store everything in `.dev-workspace.json`, which
// is gitignored. Nothing here is deployed: `api/` is the serverless surface, this is the
// stand-in that `npm run dev` uses when no deployment is configured.
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// `.dev-workspace.json` in the repository; a test points it somewhere disposable.
const STORE = process.env.SKY_DEV_WORKSPACE || join(dirname(fileURLToPath(import.meta.url)), '..', '.dev-workspace.json');

type Mode = { key: string; name: string; description: string; temperature: number; tokens: number; priority: number; instruction: string }
type Prompt = { id: number; title: string; category: string; body: string }
type Turn = { role: string; text: string; [key: string]: unknown }
type WorkspaceRow = { name: string; theme: string; mode: string; instructions: string }
type ChatRow = { id: string; title: string; pinned: boolean; messages: Turn[]; example: boolean; updated_at: string }
type Store = { workspaces: Record<string, WorkspaceRow>; chats: Record<string, Record<string, ChatRow>> }

/** The modes the composer needs before a conversation can start. */
const MODES: Mode[] = [
  { key: 'auto', name: 'Auto', description: 'Picks the style from the question.', temperature: 0.3, tokens: 700, priority: 1,
    instruction: 'Answer the question directly, then stop. Give the answer first, in one short paragraph, unless the question asks for more.' },
  { key: 'fast', name: 'Fast', description: 'The shortest useful answer.', temperature: 0.2, tokens: 400, priority: 2,
    instruction: 'Answer in as few words as the question allows. One sentence if one sentence is enough.' },
  { key: 'creative', name: 'Creative', description: 'Writing, ideas and tone.', temperature: 0.8, tokens: 900, priority: 3,
    instruction: 'Write with warmth and a clear voice. Show the draft, not a plan.' },
  { key: 'code', name: 'Code', description: 'Writing and fixing code.', temperature: 0.15, tokens: 1200, priority: 4,
    instruction: 'Write the code first in one fenced block, then at most three bullets about what matters. No preamble.' },
  { key: 'image', name: 'Create image', description: 'Render an image from a description.', temperature: 0.6, tokens: 300, priority: 5,
    instruction: 'Describe the image to draw in one sentence.' },
];

const PROMPTS: Prompt[] = [
  { id: 1, title: 'Explain it like I am new', category: 'Study', body: 'Explain how a refrigerator keeps food cold, as if I have never seen one.' },
  { id: 2, title: 'Summarise these notes', category: 'Writing', body: 'Summarise the key points from this text in five bullets: ' },
  { id: 3, title: 'Find the bug', category: 'Code', body: 'This function returns the wrong answer. Find the bug and show the fix:\n\n```js\n\n```' },
  { id: 4, title: 'A short story', category: 'Creative', body: 'Write a 150-word story about a lighthouse keeper who finds a letter.' },
  { id: 5, title: 'Practice a language', category: 'Study', body: 'Teach me ten useful Swahili phrases for a market, with pronunciation.' },
  { id: 6, title: 'Create files with SkyAct', category: 'SkyAct', body: '/act create a folder called notes and add a file todo.md with three items' },
];

export type DevRequest = IncomingMessage & { body?: unknown; query?: Record<string, string>; transport?: string }
export type DevResponse = {
  status(code: number): DevResponse
  json(body: unknown): DevResponse
  setHeader(name: string, value: string): unknown
  end(): unknown
}

function load(): Store {
  try {
    const data = JSON.parse(readFileSync(STORE, 'utf8')) as Partial<Store> | null;
    if (data && typeof data === 'object') return { workspaces: data.workspaces ?? {}, chats: data.chats ?? {} };
  } catch { /* first run, or a store that was deleted */ }
  return { workspaces: {}, chats: {} };
}

function save(data: Store) {
  writeFileSync(STORE, JSON.stringify(data, null, 2) + '\n');
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const profile = (id: string, row: WorkspaceRow) => ({ id, name: row.name, theme: row.theme, mode: row.mode, instructions: row.instructions });
const chatOf = (row: ChatRow) => ({ id: row.id, title: row.title, pinned: row.pinned, messages: row.messages, example: row.example, updated_at: row.updated_at });

const validTurns = (messages: unknown): messages is Turn[] => Array.isArray(messages) && messages.length > 0
  && messages.every(turn => turn && typeof turn.text === 'string' && (turn.text as string).trim() && (turn.role === 'user' || turn.role === 'assistant'));

/** The dev workspace: the four routes the app needs before it can talk to a model. */
export async function devWorkspace(name: string, request: DevRequest, res: DevResponse) {
  let method = request.method ?? 'GET';
  // A browser behind a proxy that strips headers can still reach this route through the
  // desktop envelope: a POST whose body carries the method and the id. Search needs neither,
  // so this is the only transport that survives a request emptied of its headers.
  let carried = '';
  let payload = request.body;
  if (typeof payload === 'string' && payload.startsWith('{')) {
    try { payload = JSON.parse(payload); } catch { /* not an envelope */ }
  }
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const { method: inside, workspace: named, body } = payload as { method?: unknown; workspace?: unknown; body?: unknown };
    if (typeof inside === 'string' && ['GET', 'POST', 'PUT', 'DELETE'].includes(inside)) {
      method = inside;
      carried = typeof named === 'string' ? named : '';
      request.body = body;
    }
  }
  // Either header carries the same opaque id; a proxy that strips `authorization` still
  // passes `x-sky-workspace`, and `transport` says which one arrived so the terminal answers
  // "did the browser send a workspace at all?" without a second guess.
  const bearer = String(request.headers.authorization ?? '').replace(/^Bearer /, '');
  const named = String(request.headers['x-sky-workspace'] ?? '').trim();
  const id = carried || bearer || named;
  request.transport = carried ? 'envelope' : bearer ? 'bearer' : named ? 'header' : 'none';
  if (method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'no-store');

  if (name === 'prompts') return res.status(200).json(PROMPTS);
  if (name === 'modes') {
    // The training report is a database row; there is nothing to invent for it.
    if (request.query?.report === 'training') return res.status(404).json({ error: 'The training report lives in the database, not in the dev workspace.' });
    return res.status(200).json(MODES);
  }

  const store = load();
  if (name === 'workspace') {
    if (method === 'POST' && !id) {
      const uid = randomUUID();
      store.workspaces[uid] = { name: 'Guest user', theme: 'light', mode: 'auto', instructions: '' };
      save(store);
      return res.status(201).json({ id: uid });
    }
    if (!UUID.test(id)) return res.status(401).json({ error: 'Workspace required' });
    // A dev store is throwaway — deleted with the checkout, or by a sandbox that did not keep
    // the gitignored file — while a browser keeps the id it was given. So an id that looks
    // real is adopted rather than refused: the preview opens instead of showing the same
    // "couldn't connect" banner until someone clears localStorage. `api/` still answers 404
    // here, and the client heals from that too; this is the dev backend being forgiving.
    const row = store.workspaces[id] ?? (store.workspaces[id] = { name: 'Guest user', theme: 'light', mode: 'auto', instructions: '' });
    if (method === 'GET') return res.status(200).json(profile(id, row));
    if (method === 'PUT') {
      const body = (request.body ?? {}) as Partial<WorkspaceRow>;
      if (typeof body.name === 'string' && body.name.trim()) row.name = body.name.trim().slice(0, 40);
      if (typeof body.instructions === 'string') row.instructions = body.instructions.slice(0, 320);
      if (body.theme === 'dark' || body.theme === 'light') row.theme = body.theme;
      if (typeof body.mode === 'string' && /^[a-z]{1,24}$/.test(body.mode)) row.mode = body.mode;
      save(store);
      return res.status(200).json(profile(id, row));
    }
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (name === 'chats') {
    if (!UUID.test(id)) return res.status(401).json({ error: 'Workspace required' });
    const mine = store.chats[id] ?? (store.chats[id] = {});
    const body = (request.body ?? {}) as { id?: string; title?: string; pinned?: boolean; messages?: unknown; clear?: boolean };
    if (method === 'GET') {
      const list = Object.values(mine)
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || String(b.updated_at).localeCompare(String(a.updated_at)));
      return res.status(200).json(list.map(chatOf));
    }
    if (method === 'DELETE') {
      if (body.clear === true) store.chats[id] = {};
      else if (UUID.test(body.id ?? '')) delete mine[body.id as string];
      else return res.status(400).json({ error: 'Invalid chat id' });
      save(store);
      return res.status(200).json({ ok: true });
    }
    if (method === 'POST') {
      if (!UUID.test(body.id ?? '') || typeof body.title !== 'string' || !body.title.trim() || !validTurns(body.messages)) {
        return res.status(400).json({ error: 'Invalid messages or chat too long' });
      }
      const row: ChatRow = {
        id: body.id as string, title: body.title.trim().slice(0, 100), pinned: body.pinned === true,
        messages: body.messages, example: false, updated_at: new Date().toISOString(),
      };
      mine[row.id] = row;
      save(store);
      return res.status(201).json(chatOf(row));
    }
    if (method === 'PUT') {
      const row = mine[body.id ?? ''];
      if (!UUID.test(body.id ?? '')) return res.status(400).json({ error: 'Invalid chat id' });
      if (!row) return res.status(404).json({ error: 'Chat not found' });
      if (typeof body.title === 'string' && body.title.trim()) row.title = body.title.trim().slice(0, 100);
      if (typeof body.pinned === 'boolean') row.pinned = body.pinned;
      if (body.messages !== undefined) {
        if (!validTurns(body.messages)) return res.status(400).json({ error: 'Invalid messages or chat too long' });
        row.messages = body.messages;
        row.updated_at = new Date().toISOString();
      }
      save(store);
      return res.status(200).json(chatOf(row));
    }
    return res.status(405).json({ error: 'Method not allowed' });
  }

  return undefined;
}

/** The routes this module answers. Anything else still needs the deployment. */
export const DEV_ROUTES = ['workspace', 'chats', 'prompts', 'modes'];

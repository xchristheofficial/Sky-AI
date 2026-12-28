import supabase from './db-client.js';
import { clientRequest } from '../server/desktop-request.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fields = 'id,title,pinned,messages,example,updated_at';
const validDoc = d => d == null || (typeof d === 'object' && typeof d.name === 'string' && d.name.length <= 512 && typeof d.text === 'string' && d.text.length <= 50000 &&
  (d.files == null || (Array.isArray(d.files) && d.files.length <= 5 && d.files.every(f => f && uuid.test(f.id) && typeof f.name === 'string' && f.name.length <= 512 && typeof f.type === 'string' && f.type.length <= 240 && Number.isInteger(f.size) && f.size >= 0 && f.size <= 26214400))));
const validSources = sources => sources == null || Array.isArray(sources) && sources.length <= 5 && sources.every(s => s && typeof s.title === 'string' && s.title.length <= 180 && typeof s.snippet === 'string' && s.snippet.length <= 540 && typeof s.url === 'string' && s.url.length <= 2500 && URL.canParse(s.url) && s.url.startsWith('https://'));
// Two consecutive user turns are valid when the first response was stopped.
const validTurns = m => Array.isArray(m) && m.length > 0 && m.length <= 400 &&
  m.every((t, i) => t && typeof t.text === 'string' && t.text.trim() && t.text.length <= 16000 &&
    (t.role === 'user' || (t.role === 'assistant' && m[i - 1]?.role === 'user')) && validDoc(t.document) && validSources(t.sources) &&
    (t.image == null || (t.role === 'assistant' && typeof t.image === 'string' && uuid.test(t.image)))) &&
  JSON.stringify(m).length <= 900000;

async function removeMedia(workspace, oldTurns, kept = []) {
  const live = new Set(kept.map(t => t.image));
  const paths = oldTurns.filter(t => t.image && uuid.test(t.image) && !live.has(t.image)).map(t => `${workspace}/${t.image}.png`);
  const ids = turns => turns.flatMap(t => t.document?.files?.map(f => f.id) || []);
  const keptIds = new Set(ids(kept));
  const discarded = ids(oldTurns).filter(id => uuid.test(id) && !keptIds.has(id)).map(id => `${workspace}/uploads/${id}`);
  if (paths.length || discarded.length) {
    const { error } = await supabase.storage.from('sky-files').remove([...paths, ...discarded]);
    if (error) console.error('Could not remove discarded media', error.name);
  }
  if (paths.length) {
    const { error } = await supabase.storage.from('sky-images').remove(paths);
    if (error) console.error('Could not remove discarded images', error.name);
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Sky-Workspace');
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const input = clientRequest(req, res);
    if (!input) return;
    const { method, workspace, body } = input;
    if (!uuid.test(workspace)) return res.status(401).json({ error: 'Workspace required' });
    if (method === 'GET') {
      const { data, error } = await supabase.from('sky_chats').select(fields).eq('workspace_id', workspace).order('example').order('updated_at', { ascending: false });
      if (error) throw error;
      return res.status(200).json(data);
    }
    const { id, title, pinned, messages, clear } = body || {};
    if (!uuid.test(id) && !(method === 'DELETE' && clear === true)) return res.status(400).json({ error: 'Invalid chat id' });
    if (method === 'DELETE') {
      let query = supabase.from('sky_chats').delete().eq('workspace_id', workspace);
      if (clear !== true) query = query.eq('id', id);
      const { data: removed, error } = await query.select('messages');
      if (error) throw error;
      await removeMedia(workspace, removed.flatMap(row => row.messages));
      return res.status(200).json({ ok: true });
    }
    const changes = {};
    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim() || title.length > 100) return res.status(400).json({ error: 'Invalid title' });
      changes.title = title.trim();
    }
    if (typeof pinned === 'boolean') changes.pinned = pinned;
    if (messages !== undefined) {
      if (!validTurns(messages)) return res.status(400).json({ error: 'Invalid messages or chat too long' });
      changes.messages = messages.map(({ role, text, document, image, search, sources, voice, imageStyle }) => ({
        role, text, ...(image ? { image } : {}), ...(search === true ? { search: true } : {}), ...(voice === true ? { voice: true } : {}),
        ...(typeof imageStyle === 'string' ? { imageStyle: imageStyle.slice(0, 24) } : {}),
        ...(sources ? { sources: sources.map(({ title, snippet, url }) => ({ title, snippet, url })) } : {}),
        ...(document ? { document: { name: document.name, text: document.text, files: document.files?.map(({ id, name, type, size, readable }) => ({ id, name, type, size, readable: readable === true })) } } : {}),
      }));
      changes.updated_at = new Date().toISOString();
      changes.example = false;
    }
    if (method === 'POST') {
      if (!changes.title || !changes.messages) return res.status(400).json({ error: 'Title and messages are required' });
      const { data, error } = await supabase.from('sky_chats').insert({ ...changes, id, workspace_id: workspace }).select(fields).single();
      if (error?.code === '23505') {
        const { data: existing, error: conflict } = await supabase.from('sky_chats').select(fields).eq('workspace_id', workspace).eq('id', id).maybeSingle();
        if (conflict) throw conflict;
        if (!existing) return res.status(409).json({ error: 'Chat unavailable' });
        return res.status(200).json(existing);
      }
      if (error) throw error;
      return res.status(201).json(data);
    }
    if (method === 'PUT') {
      if (!Object.keys(changes).length) return res.status(400).json({ error: 'Missing updates' });
      const previous = changes.messages && await supabase.from('sky_chats').select('messages').eq('workspace_id', workspace).eq('id', id).maybeSingle();
      if (previous?.error) throw previous.error;
      const { data, error } = await supabase.from('sky_chats').update(changes).eq('workspace_id', workspace).eq('id', id).select(fields).maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'Chat not found' });
      if (previous?.data) await removeMedia(workspace, previous.data.messages, changes.messages);
      return res.status(200).json(data);
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Chats error:', err.message);
    return res.status(500).json({ error: 'Unable to access your chats' });
  }
}

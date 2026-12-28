import supabase from './db-client.js';
import { clientRequest } from '../server/desktop-request.js';

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fields = 'name,theme,mode,instructions';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Sky-Workspace');
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const input = clientRequest(req, res);
    if (!input) return;
    const { method, workspace: id, body } = input;
    if (method === 'POST' && !id) {
      const { data: samples, error: samplesError } = await supabase.from('sky_chats').select('title,pinned,messages,updated_at').is('workspace_id', null).eq('example', true).order('updated_at', { ascending: false });
      if (samplesError) throw samplesError;
      const { data, error } = await supabase.from('sky_workspaces').insert({}).select('id').single();
      if (error) throw error;
      if (samples?.length) {
        const { error: insertError } = await supabase.from('sky_chats').insert(samples.map(c => ({ ...c, workspace_id: data.id, example: true }))).select('id');
        if (insertError) {
          await supabase.from('sky_workspaces').delete().eq('id', data.id);
          throw insertError;
        }
      }
      return res.status(201).json(data);
    }
    if (!idPattern.test(id)) return res.status(401).json({ error: 'Workspace required' });
    if (method === 'GET') {
      const { data, error } = await supabase.from('sky_workspaces').select(fields).eq('id', id).maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'Workspace not found' });
      return res.status(200).json(data);
    }
    if (method === 'PUT') {
      const { name, theme, mode, instructions } = body || {};
      const changes = {};
      if (typeof name === 'string' && name.trim() && name.trim().length <= 40) changes.name = name.trim();
      if (typeof instructions === 'string' && instructions.length <= 320) changes.instructions = instructions.trim();
      if (theme === 'dark' || theme === 'light') changes.theme = theme;
      if (typeof mode === 'string' && /^[a-z]{1,24}$/.test(mode)) changes.mode = mode;
      if (!Object.keys(changes).length) return res.status(400).json({ error: 'Check the settings and try again' });
      const { data, error } = await supabase.from('sky_workspaces').update(changes).eq('id', id).select(fields).maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'Workspace not found' });
      return res.status(200).json(data);
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Workspace error:', err.message);
    return res.status(500).json({ error: 'Unable to open your workspace' });
  }
}

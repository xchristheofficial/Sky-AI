import supabase from './db-client.js';
import { randomUUID } from 'node:crypto';
import { workspaceOf } from '../server/desktop-request.js';

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const storage = supabase.storage.from('sky-files');
const maxBytes = 25 * 1024 * 1024;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Sky-Workspace');
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const owner = workspaceOf(req);
    if (!uuid.test(owner)) return res.status(401).json({ error: 'Reopen your workspace to use files.' });
    const path = key => `${owner}/uploads/${key}`;
    if (req.method === 'GET') {
      const { id } = req.query;
      if (!uuid.test(id)) return res.status(400).json({ error: 'Invalid file.' });
      const { data, error } = await storage.createSignedUrl(path(id), 300);
      if (error || !data) return res.status(404).json({ error: 'The uploaded file is not available.' });
      return res.status(200).json({ url: data.signedUrl });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const { size, bytes } = req.body ?? {};
    if (!Number.isInteger(size) || size < 0 || size > maxBytes) return res.status(400).json({ error: 'Each attachment can be up to 25 MB.' });
    const { data: user, error: lookup } = await supabase.from('sky_workspaces').select('id').eq('id', owner).maybeSingle();
    if (lookup) throw lookup;
    if (!user) return res.status(401).json({ error: 'Reopen Sky to upload a file.' });
    const id = randomUUID();
    // Large objects go straight to a single signed path rather than through a
    // serverless JSON request. The bucket also enforces the size limit.
    if (size > 2500000) {
      const { data, error } = await storage.createSignedUploadUrl(path(id), { upsert: false });
      if (error) throw error;
      return res.status(201).json({ id, put: data.signedUrl });
    }
    if (typeof bytes !== 'string') return res.status(400).json({ error: 'Missing file data.' });
    const buffer = Buffer.from(bytes, 'base64');
    if (buffer.length !== size) return res.status(400).json({ error: 'The file is incomplete.' });
    const { error } = await storage.upload(path(id), buffer, { contentType: 'application/octet-stream', upsert: false });
    if (error) throw error;
    return res.status(201).json({ id });
  } catch (error) {
    console.error('Attachment storage failed', error.name);
    return res.status(503).json({ error: 'Couldn’t store the file. Please try again.' });
  }
}

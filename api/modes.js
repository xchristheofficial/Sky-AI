import supabase from './db-client.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Sky-Workspace');
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    if (req.query?.report === 'training') {
      const { data, error } = await supabase.from('sky_model_reports')
        .select('outcome,limitations,scenario,corpus,compute,duration').eq('id', 'training').single();
      if (error) throw error;
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json(data);
    }
    const { data, error } = await supabase.from('sky_modes').select('*').order('priority', { ascending: true });
    if (error) throw error;
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
    return res.status(200).json(data);
  } catch (err) {
    console.error('Modes error:', err.message);
    return res.status(500).json({ error: 'Unable to load response modes' });
  }
}

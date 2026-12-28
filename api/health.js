// GET /api/health — what the deployment is actually carrying.
//
// The pack is declared to Vercel with includeFiles, which file tracing cannot verify: without
// this route, a deployment that shipped no pack looks healthy and answers nothing. It reports
// counts only. No row, no question and no conversation ever appears here.
import { packStatus } from '../server/pack/health.js';

export default function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const pack = packStatus();
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    ok: pack.built,
    pack: { built: pack.built, shards: pack.shards, megabytes: Math.round((pack.bytes / 1048576) * 100) / 100, kinds: pack.kinds },
    readers: ['quick', 'clock', 'geography', 'profile', 'ranking', 'codes', 'airports', 'states', 'zones', 'symbols', 'chemistry', 'facts', 'spelling', 'notes'],
  });
}

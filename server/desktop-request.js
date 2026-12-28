// Some WebViews cannot complete cross-origin OPTIONS from a local app URL.
// Desktop uses a simple POST, keeping the workspace capability in the HTTPS
// body, never in the URL. Both transports go through the same route checks.
export function clientRequest(req, res) {
  if (req.query?.desktop !== '1') {
    return { method: req.method, workspace: req.headers.authorization?.replace(/^Bearer /, '') || '', body: req.body };
  }
  if (req.method === 'POST' && /^text\/plain(?:;|$)/i.test(req.headers['content-type'] || '')) {
    try {
      const raw = req.body;
      const { method, workspace = '', body } = typeof raw === 'string' || Buffer.isBuffer(raw) ? JSON.parse(String(raw)) : raw;
      if (['GET', 'POST', 'PUT', 'DELETE'].includes(method) && typeof workspace === 'string' &&
          (body === undefined || (body && typeof body === 'object' && !Array.isArray(body)))) {
        return { method, workspace, body };
      }
    } catch { /* Invalid envelope: do not turn a failed read into workspace creation. */ }
  }
  res.status(400).json({ error: 'Invalid desktop request' });
  return null;
}

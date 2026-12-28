// Some WebViews cannot complete cross-origin OPTIONS from a local app URL.
// Desktop uses a simple POST, keeping the workspace capability in the HTTPS
// body, never in the URL. Both transports go through the same route checks.
/**
 * The workspace capability, from either header.
 *
 * `Authorization: Bearer` is the documented transport. `X-Sky-Workspace` carries the same
 * opaque id for environments that strip credentials from proxied requests — a preview proxy
 * in front of a dev server, for one — and is never a cookie, so it grants nothing on its own.
 */
export function workspaceOf(req) {
  const bearer = req.headers.authorization?.replace(/^Bearer /, '') || '';
  if (bearer) return bearer;
  const named = req.headers['x-sky-workspace'];
  return typeof named === 'string' ? named.trim() : '';
}

export function clientRequest(req, res) {
  if (req.query?.desktop !== '1') {
    return { method: req.method, workspace: workspaceOf(req), body: req.body };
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

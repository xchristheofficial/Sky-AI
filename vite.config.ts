import { existsSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import { devRespond } from './dev/respond'
import { DEV_ROUTES, devWorkspace } from './dev/workspace'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const ROOT = dirname(fileURLToPath(import.meta.url))
const API_DIR = join(ROOT, 'api')
const BODY_LIMIT = 4 * 1024 * 1024

/** The subset of the Vercel request that the routes under api/ actually read. */
type RouteRequest = IncomingMessage & { body?: unknown; query?: Record<string, string> }

type RouteResponse = ServerResponse & {
  status(code: number): RouteResponse
  json(body: unknown): RouteResponse
  send(body: unknown): RouteResponse
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((done, fail) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > BODY_LIMIT) {
        fail(new Error('Request body is larger than 4 MB'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!chunks.length) return done(undefined)
      const text = Buffer.concat(chunks).toString('utf8')
      if (/json/i.test(String(req.headers['content-type'] ?? ''))) {
        try {
          return done(JSON.parse(text))
        } catch {
          return done(text)
        }
      }
      done(text)
    })
    req.on('error', fail)
  })
}

/** Vercel's two helpers, over a plain ServerResponse. */
function decorate(res: ServerResponse): RouteResponse {
  const shim = res as RouteResponse
  shim.status = (code: number) => {
    res.statusCode = code
    return shim
  }
  shim.json = (body: unknown) => {
    if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify(body))
    return shim
  }
  shim.send = (body: unknown) => {
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
    return shim
  }
  return shim
}

/**
 * Runs the real handlers under api/ in `npm run dev`.
 *
 * Without this, Vite serves `api/health.js` as a module — the browser gets JavaScript where
 * it asked for JSON, and the app silently loses every route. The handlers that need the
 * deployment environment (Supabase, the model) still cannot run here; they say so in JSON
 * instead of failing silently, and SKY_API_PROXY can point /api at a real deployment.
 */
function devApi(): Plugin {
  return {
    name: 'sky-dev-api',
    apply: 'serve',
    configureServer(server) {
      const logger = server.config.logger
      // The server modules are imported once and then cached by the module graph, so without
      // this an edit under server/ leaves the preview answering from the previous version until
      // the process is restarted by hand — which looks exactly like a fix that did not work.
      // Vite already restarts for its own config; the answer code deserves the same.
      server.watcher.add([join(ROOT, 'server'), join(ROOT, 'dev')])
      server.watcher.on('change', file => {
        if (file.endsWith('.js') || file.endsWith('.ts') || file.endsWith('.mjs')) void server.restart().catch(() => {})
      })
      server.middlewares.use('/api', (req, res) => {
        const reply = decorate(res)
        // One line per request: a preview that fails in the browser and not in curl is a
        // question about what the browser actually sent, and this is the answer.
        const started = Date.now()
        res.on('close', () => {
          const said = (req as { transport?: string }).transport
          const via = said ? ` workspace=${said}` : ''
          logger.info(`[api] ${req.method} ${req.url} → ${res.statusCode} (${Date.now() - started} ms)${via}`)
        })
        void (async () => {
          const url = new URL(req.url ?? '/', 'http://localhost')
          const name = url.pathname.replace(/^\/+/, '').replace(/\/$/, '')
          const file = resolve(API_DIR, `${name}.js`)
          if (!name || !file.startsWith(API_DIR) || !existsSync(file)) {
            return reply.status(404).json({ error: `No route named ${JSON.stringify(name)}; the routes are the files in api/.` })
          }
          try {
            const request = req as RouteRequest
            request.body = await readBody(req)
            request.query = Object.fromEntries(url.searchParams)
            // The four routes the app needs before it can talk to a model have a local
            // stand-in, so the preview opens with a workspace instead of an error banner.
            if (DEV_ROUTES.includes(name)) {
              const handled = await devWorkspace(name, request, reply)
              if (handled !== undefined) return
            }
            // The model cannot run in a checkout; the reference layer can. Answer from it.
            if (name === 'response' && req.method === 'POST') {
              await devRespond(request, reply)
              return
            }
            // Re-import when the route file changes, so an edit does not need a restart.
            const stamp = statSync(file).mtimeMs
            const module = await import(`${pathToFileURL(file).href}?v=${stamp}`)
            const handler = module.default as ((request: IncomingMessage, response: RouteResponse) => unknown) | undefined
            if (typeof handler !== 'function') throw new Error(`${name}.js has no default export`)
            await handler(request, reply)
          } catch (error) {
            const detail = error instanceof Error ? error.message : String(error)
            const missingEnvironment = /supabaseUrl is required|SUPABASE|createClient/i.test(detail)
            if (!res.headersSent) {
              reply.status(missingEnvironment ? 503 : 500).json({
                error: missingEnvironment ? 'This route needs the deployment environment' : 'The route failed',
                detail,
                hint: 'Set SKY_API_PROXY=https://your-deployment.vercel.app to send /api there instead.',
              })
            } else if (!res.writableEnded) {
              res.end()
            }
          }
        })()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(async ({ mode }) => {
  const plugins = [react(), tailwindcss(), devApi()];
  try {
    // @ts-expect-error The optional editor plugin has no declaration file.
    const m = await import('./.vite-source-tags.js');
    plugins.push(m.sourceTags());
  } catch { /* Builds outside the editor do not ship this plugin. */ }

  const env = loadEnv(mode, process.cwd(), ['VITE_', 'NEXT_PUBLIC_']);
  const processEnvDefines: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    processEnvDefines[`process.env.${key}`] = JSON.stringify(value);
  }
  // The serverless functions live in api/ and only run under Vercel. Point the
  // dev server at a deployment (or `vercel dev`) to exercise them locally.
  const api = (env.VITE_API_PROXY || process.env.SKY_API_PROXY || '').trim();

  return {
    plugins,
    server: {
      host: true,
      allowedHosts: true as const,
      proxy: api ? { '/api': { target: api, changeOrigin: true, secure: true } } : undefined,
    },
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    define: processEnvDefines,
  };
})

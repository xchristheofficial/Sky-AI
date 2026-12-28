# Deploying

Vercel hosts the static bundle and the serverless functions. `vercel.json` is the contract:

```json
{
  "buildCommand": "npm run build:knowledge && npm run build",
  "installCommand": "npm install --ignore-scripts"
}
```

## The pack has to be declared

The loader reads `server/knowledge/**` with a dynamic `readFileSync`, which Vercel's file
tracing cannot see. `vercel.json` names it in `functions["api/response.js"].includeFiles`;
without that line the pack would simply be missing in production, and Sky would answer
nothing from it while looking perfectly healthy.

## Braces and headers

- `/assets/*` is immutable for a year — Vite fingerprints those file names.
- `/sky-worker.js` and `/manifest.webmanifest` revalidate, so a new service worker ships.
- Every response carries `X-Content-Type-Options: nosniff`, a referrer policy, and a frame
  policy that keeps the app out of other people's frames.

## Environment

| variable | why |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | the conversation store and the public subject notes |
| model storage | the GGUF cache lives in the function's own writable storage |

Nothing else is needed: there is no model API key, because the model is downloaded and run
locally on the first request that needs it.

## Checking a deployment

1. `npm run check` locally — lint, build, both suites, the scoreboard.
2. `GET /api/health` — `ok: true` and a shard count near 102 means the pack shipped. This is
   the check that catches the failure nothing else does: the pack is named in `includeFiles`,
   which file tracing cannot verify, so a build without it looks perfectly healthy.
3. Ask a pack question ("what is the capital of Kenya") and look for the source link: that
   proves the pack shipped.
4. Ask an open question and watch tokens arrive: that proves inference started.
5. Reload twice and check the service worker did not pin a stale bundle.

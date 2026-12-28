import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(async ({ mode }) => {
  const plugins = [react(), tailwindcss()];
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

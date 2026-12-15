import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig(({ mode, command }) => {
  // read BROWSER from .env so the auto-open target is configurable, not hardcoded
  const env = loadEnv(mode, process.cwd(), '')
  if (env.BROWSER) process.env.BROWSER = env.BROWSER

  // Fail Vercel builds that forgot VITE_API_URL, so a preview/staging build can never
  // silently fall back to a wrong (or production) backend. Local and CI builds are unaffected.
  if (command === 'build' && process.env.VERCEL) {
    const apiUrl = (env.VITE_API_URL || '').trim()
    if (!apiUrl) {
      throw new Error(
        `VITE_API_URL is not set for this Vercel build (environment: ${process.env.VERCEL_ENV}). ` +
        'Set it in Vercel -> Settings -> Environment Variables for Production and Preview.'
      )
    }
    // Service paths are relative to /api (e.g. "/v1/auth/login"): without it every REST call 404s
    // while SignalR still connects, which is confusing to debug.
    if (!/^https:\/\/[^/]+\/api\/?$/.test(apiUrl)) {
      throw new Error(`VITE_API_URL must look like https://<backend-host>/api (got: ${apiUrl}).`)
    }
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    build: {
      target: 'esnext',
      chunkSizeWarningLimit: 1200,
    },
    server: {
      port: 5173,
      strictPort: true,
      host: true,
      open: false,
      proxy: {
        '/api': { target: new URL(env.VITE_API_URL || 'http://localhost:51283/api').origin, changeOrigin: true },
        '/hubs': { target: new URL(env.VITE_API_URL || 'http://localhost:51283/api').origin, changeOrigin: true, ws: true },
        '/uploads': { target: new URL(env.VITE_API_URL || 'http://localhost:51283/api').origin, changeOrigin: true },
      },
    },
  }
})

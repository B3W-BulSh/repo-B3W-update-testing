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
    // Pre-bundle every package that the running app imports, so each dev session bundles all
    // of them at startup. Otherwise a package first reached from a lazy page is pre-bundled
    // again in the middle of a session, and the browser can load two copies of React: blank
    // page, "Invalid hook call" (#260). When the app imports a new package or subpath, add it here.
    // Not listed: gsap and html5-qrcode. Only QrCameraScanner.jsx, ui/music-portfolio.tsx and
    // ui/lumina-interactive-list.tsx import them, and no page uses these files.
    optimizeDeps: {
      include: [
        '@ark-ui/react/combobox',
        '@ark-ui/react/date-picker',
        '@ark-ui/react/portal',
        '@microsoft/signalr',
        'axios',
        'clsx',
        'framer-motion',
        'lenis',
        'lucide-react',
        'motion/react',
        'qrcode',
        'react',
        'react-day-picker',
        'react-day-picker/locale',
        'react-dom',
        'react-dom/client',
        'react-router-dom',
        'react/jsx-dev-runtime',
        'react/jsx-runtime',
        'tailwind-merge',
        'three',
        'three/addons/controls/OrbitControls.js',
      ],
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

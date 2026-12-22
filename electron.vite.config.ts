import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { resolve } from 'node:path'

const PROD_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ')

const DEV_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' ws://localhost:* http://localhost:*",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ')

function cspPlugin(): Plugin {
  return {
    name: 'samyak-csp',
    transformIndexHtml(html, ctx) {
      const isDev = Boolean((ctx as { server?: unknown }).server)
      return html.replace('__SAMYAK_CSP__', isDev ? DEV_CSP : PROD_CSP)
    }
  }
}

// Bundle the pure-TypeScript core package and zod into main/preload so the
// packaged app needs no node_modules directory.
const coreAlias = [
  {
    find: /^@samyak\/core\/api-types$/,
    replacement: resolve(__dirname, 'packages/core/src/api-types.ts')
  },
  { find: /^@samyak\/core$/, replacement: resolve(__dirname, 'packages/core/src/index.ts') },
  {
    find: /^@samyak\/platform-windows$/,
    replacement: resolve(__dirname, 'packages/platform/windows/src/index.ts')
  },
  {
    find: /^@samyak\/platform-linux$/,
    replacement: resolve(__dirname, 'packages/platform/linux/src/index.ts')
  }
]

export default defineConfig({
  main: {
    resolve: { alias: coreAlias },
    ssr: { noExternal: ['@samyak/core', '@samyak/platform-windows', '@samyak/platform-linux', 'zod'] },
    build: {
      externalizeDeps: false,
      rollupOptions: {
        external: ['electron'],
        input: { index: resolve(__dirname, 'src/main/index.ts') }
      }
    }
  },
  preload: {
    resolve: { alias: coreAlias },
    ssr: { noExternal: ['@samyak/core', '@samyak/platform-windows', '@samyak/platform-linux', 'zod'] },
    build: {
      externalizeDeps: false,
      rollupOptions: {
        external: ['electron'],
        input: { index: resolve(__dirname, 'src/preload/index.ts') }
      }
    }
  },
  renderer: {
    root: 'src/renderer',
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/renderer/index.html') }
      }
    },
    plugins: [react(), cspPlugin()]
  }
})

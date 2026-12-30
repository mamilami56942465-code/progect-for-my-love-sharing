import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { createAiMysteryRouter } from './server/aiMysteryRouter.ts'

const root = resolve(fileURLToPath(new URL('.', import.meta.url)))
if (!process.env.GEMINI_API_KEY?.trim() && typeof process.loadEnvFile === 'function') {
  for (const envName of ['.env.local', '.env']) {
    const envPath = resolve(root, envName)
    if (existsSync(envPath)) {
      try {
        process.loadEnvFile(envPath)
      } catch {
        // Ignore malformed optional local env file
      }
    }
  }
}

const distRoot = resolve(root, 'dist')
const port = Number(process.env.PORT ?? 3000)
const isProd = process.env.NODE_ENV === 'production'

async function startServer(): Promise<void> {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    next()
  })
  app.use(express.json({ limit: '256kb' }))

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.json({ status: 'ok', aiEnabled: Boolean(process.env.GEMINI_API_KEY?.trim()) })
  })

  app.use('/api/ai', createAiMysteryRouter())

  if (!isProd) {
    // HMR is disabled in this preview environment; serve a zero-WebSocket /@vite/client
    // module before vite.middlewares so dev CSS injection and import.meta.hot work
    // without triggering WebSocket connection errors to port 24678.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (!url.startsWith('.') && !url.startsWith('/'))) return url;
  const sep = url.includes('?') ? '&' : '?';
  return url + sep + queryToInject;
}
export class ErrorOverlay extends HTMLElement {}
`)
    })

    const { createServer: createViteServer } = await import('vite')
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
      },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  } else {
    app.use(
      express.static(distRoot, {
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
          } else if (filePath.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
          }
          res.setHeader('X-Content-Type-Options', 'nosniff')
          res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
        },
      }),
    )

    app.use((_req, res) => {
      const indexFile = resolve(distRoot, 'index.html')
      if (!existsSync(indexFile)) {
        res.status(503).json({ error: 'App build not found.' })
        return
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
      res.sendFile(indexFile)
    })
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Love Sharing app listening on http://0.0.0.0:${port} (${isProd ? 'prod' : 'dev'})`)
  })

  const shutdown = () => {
    server.close(() => process.exit(0))
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

void startServer()

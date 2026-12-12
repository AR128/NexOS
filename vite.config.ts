import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as {
  name?: string
  version?: string
  dependencies?: Record<string, string>
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatLogTimestamp(date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0')
  const month = MONTHS[date.getMonth()]
  const year = date.getFullYear()
  const hours = String(date.getHours()).padStart(2, '0')
  const mins = String(date.getMinutes()).padStart(2, '0')
  const secs = String(date.getSeconds()).padStart(2, '0')
  return `${day}/${month}/${year} ${hours}:${mins}:${secs}`
}

function nexosDevLogger(): Plugin {
  return {
    name: 'nexos-dev-logger',
    configureServer(server) {
      server.middlewares.use('/__nexos/log', (req, res, next) => {
        if (req.method !== 'POST') {
          next()
          return
        }

        let body = ''
        req.on('data', (chunk: Buffer | string) => {
          body += typeof chunk === 'string' ? chunk : chunk.toString('utf8')
        })
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body) as {
              category?: string
              message?: string
              meta?: Record<string, unknown>
            }
            const category = (parsed.category ?? 'SYS').toUpperCase()
            const message = parsed.message ?? ''
            const metaText =
              parsed.meta && Object.keys(parsed.meta).length > 0
                ? ` ${JSON.stringify(parsed.meta)}`
                : ''
            console.log(`${formatLogTimestamp()} [${category}] ${message}${metaText}`)
          } catch {
            // Ignore malformed dev log payloads
          }
          res.statusCode = 204
          res.end()
        })
      })

      server.middlewares.use((req, res, next) => {
        const url = req.url ?? '/'
        if (url.startsWith('/__nexos/log')) {
          next()
          return
        }

        const start = performance.now()
        res.on('finish', () => {
          const durationMs = Math.round(performance.now() - start)
          const method = req.method ?? 'GET'
          const httpVersion = req.httpVersion ?? '1.1'
          const status = res.statusCode
          const sizeOrDash = res.getHeader('content-length') ?? '-'
          console.log(
            `${formatLogTimestamp()} "${method} ${url} HTTP/${httpVersion}" ${status} ${sizeOrDash} (${durationMs}ms)`,
          )
        })
        next()
      })
    },
  }
}

export default defineConfig(({ mode }) => ({
  envPrefix: ['VITE_', 'TAVILY_'],
  define: {
    __NEXOS_BUILD__: JSON.stringify({
      name: pkg.name ?? 'nexos',
      version: pkg.version ?? '0.0.0',
      mode,
      builtAt: new Date().toISOString(),
      dependencies: pkg.dependencies ?? {},
    }),
  },
  plugins: [
    react(),
    tailwindcss(),
    nexosDevLogger(),
  ],
}))

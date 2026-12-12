import { readFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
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

interface ServerLogEntry {
  id: number
  timestamp: string
  category: string
  message: string
  meta?: Record<string, unknown>
  line: string
}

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
  const history: ServerLogEntry[] = []
  const sseClients = new Set<ServerResponse>()
  let nextId = 1

  const emitLog = (category: string, message: string, line: string, meta?: Record<string, unknown>) => {
    const entry: ServerLogEntry = {
      id: nextId++,
      timestamp: formatLogTimestamp(),
      category,
      message,
      meta,
      line,
    }
    history.push(entry)
    if (history.length > 250) {
      history.splice(0, history.length - 250)
    }

    console.log(line)

    const frame = `data: ${JSON.stringify(entry)}\n\n`
    for (const client of sseClients) {
      if (!client.writableEnded) {
        client.write(frame)
      }
    }
  }

  return {
    name: 'nexos-dev-logger',
    configureServer(server) {
      server.middlewares.use('/__nexos/logs/stream', (req, res, next) => {
        if (req.method !== 'GET') {
          next()
          return
        }

        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        })
        res.write(': connected\n\n')
        for (const entry of history) {
          res.write(`data: ${JSON.stringify(entry)}\n\n`)
        }

        sseClients.add(res)
        req.on('close', () => {
          sseClients.delete(res)
        })
      })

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
            const ts = formatLogTimestamp()
            emitLog(category, message, `${ts} [${category}] ${message}${metaText}`, parsed.meta)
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
          const ts = formatLogTimestamp()
          const msg = `"${method} ${url} HTTP/${httpVersion}" ${status} ${sizeOrDash} (${durationMs}ms)`
          emitLog('HTTP', msg, `${ts} ${msg}`)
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

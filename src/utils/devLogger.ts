export interface SystemLogEntry {
  id: number
  timestamp: string
  category: string
  message: string
  meta?: Record<string, unknown>
  formatted: string
}

type SystemLogListener = (entry: SystemLogEntry) => void

const LOG_ENDPOINT = '/__nexos/log'
const MAX_BUFFER_SIZE = 200
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

let fetchInterceptorInstalled = false
let nextLogId = 1
const logBuffer: SystemLogEntry[] = []
const listeners = new Set<SystemLogListener>()

function formatTimestamp(date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0')
  const month = MONTHS[date.getMonth()]
  const year = date.getFullYear()
  const hours = String(date.getHours()).padStart(2, '0')
  const mins = String(date.getMinutes()).padStart(2, '0')
  const secs = String(date.getSeconds()).padStart(2, '0')
  return `${day}/${month}/${year} ${hours}:${mins}:${secs}`
}

export function getRecentSystemLogs(): SystemLogEntry[] {
  return [...logBuffer]
}

export function subscribeSystemLogs(listener: SystemLogListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function logSystemEvent(
  category: string,
  message: string,
  meta?: Record<string, unknown>,
): void {
  if (typeof window === 'undefined') return

  const normalizedCategory = category.toUpperCase()
  const timestamp = formatTimestamp()
  const metaText = meta && Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : ''
  const entry: SystemLogEntry = {
    id: nextLogId++,
    timestamp,
    category: normalizedCategory,
    message,
    meta,
    formatted: `${timestamp} [${normalizedCategory}] ${message}${metaText}`,
  }

  logBuffer.push(entry)
  if (logBuffer.length > MAX_BUFFER_SIZE) {
    logBuffer.splice(0, logBuffer.length - MAX_BUFFER_SIZE)
  }
  listeners.forEach((listener) => listener(entry))

  if (!import.meta.env.DEV) return

  const payload = JSON.stringify({ category: normalizedCategory, message, meta })
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' })
      if (navigator.sendBeacon(LOG_ENDPOINT, blob)) return
    }
  } catch {
    // Fall back to fetch below
  }

  void window.fetch(LOG_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: true,
  }).catch(() => {
    // Dev logger should never interrupt app execution
  })
}

export function installFetchInterceptor(): void {
  if (typeof window === 'undefined' || fetchInterceptorInstalled) return
  fetchInterceptorInstalled = true

  const originalFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url
    if (rawUrl.includes(LOG_ENDPOINT)) {
      return originalFetch(input, init)
    }

    const method = (
      init?.method ??
      (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET')
    ).toUpperCase()
    const start = performance.now()

    try {
      const response = await originalFetch(input, init)
      const ms = Math.round(performance.now() - start)
      logSystemEvent('API', `${method} ${rawUrl} -> ${response.status} (${ms}ms)`)
      return response
    } catch (error) {
      const ms = Math.round(performance.now() - start)
      logSystemEvent('API', `${method} ${rawUrl} -> FAILED (${ms}ms)`, {
        error: error instanceof Error ? error.message : String(error),
      })
      throw error
    }
  }
}

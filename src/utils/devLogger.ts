const LOG_ENDPOINT = '/__nexos/log'
let fetchInterceptorInstalled = false

export function logSystemEvent(
  category: string,
  message: string,
  meta?: Record<string, unknown>,
): void {
  if (!import.meta.env.DEV || typeof window === 'undefined') return

  const payload = JSON.stringify({ category, message, meta })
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
  if (!import.meta.env.DEV || typeof window === 'undefined' || fetchInterceptorInstalled) return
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

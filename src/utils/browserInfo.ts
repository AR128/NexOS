export interface BrowserInfo {
  browser: string | null
  engine: string | null
  platform: string | null
  mobile: boolean
  language: string | null
  timeZone: string | null
  logicalProcessors: number | null
  deviceMemoryGb: number | null
  online: boolean
  screen: {
    width: number
    height: number
    pixelRatio: number
  } | null
}

export interface StorageInfo {
  usage: number | null
  quota: number | null
  persisted: boolean | null
}

interface NavigatorUAData {
  brands?: Array<{ brand: string; version: string }>
  platform?: string
  mobile?: boolean
}

function safeRead<T>(reader: () => T): T | null {
  try {
    return reader()
  } catch {
    return null
  }
}

function detectBrowserName(uaData: NavigatorUAData | null, ua: string): string | null {
  const brands = Array.isArray(uaData?.brands)
    ? uaData.brands.filter((b) => !/not.?a.?brand/i.test(b.brand))
    : []

  if (brands.length > 0) {
    const named = brands.find((b) => b.brand !== 'Chromium') ?? brands[0]
    const label = named.brand === 'Google Chrome' ? 'Chrome' : named.brand
    return `${label} ${named.version}`
  }

  const patterns: Array<[RegExp, string]> = [
    [/Edg\/(\d+)/, 'Microsoft Edge'],
    [/OPR\/(\d+)/, 'Opera'],
    [/Firefox\/(\d+)/, 'Firefox'],
    [/Chrome\/(\d+)/, 'Chrome'],
    [/Version\/(\d+)[.\d]* .*Safari\//, 'Safari'],
  ]
  for (const [pattern, label] of patterns) {
    const match = pattern.exec(ua)
    if (match) return `${label} ${match[1]}`
  }
  return null
}

function detectEngine(ua: string): string | null {
  if (/Gecko\/\d/.test(ua) && /Firefox\//.test(ua)) return 'Gecko'
  if (/Chrome\/|Chromium\/|Edg\//.test(ua)) return 'Blink'
  if (/AppleWebKit\//.test(ua)) return 'WebKit'
  return null
}

function detectPlatform(uaData: NavigatorUAData | null, ua: string): string | null {
  if (typeof uaData?.platform === 'string' && uaData.platform) return uaData.platform
  if (/Windows NT/.test(ua)) return 'Windows'
  if (/iPhone|iPad|iPod/.test(ua)) return 'iOS'
  if (/Mac OS X/.test(ua)) return 'macOS'
  if (/Android/.test(ua)) return 'Android'
  if (/CrOS/.test(ua)) return 'ChromeOS'
  if (/Linux/.test(ua)) return 'Linux'
  return null
}

export function getBrowserInfo(): BrowserInfo {
  const nav = navigator as Navigator & {
    userAgentData?: NavigatorUAData
    deviceMemory?: number
  }
  const ua = nav.userAgent ?? ''
  const uaData = nav.userAgentData ?? null

  return {
    browser: detectBrowserName(uaData, ua),
    engine: detectEngine(ua),
    platform: detectPlatform(uaData, ua),
    mobile: uaData ? uaData.mobile === true : /Mobi|Android|iPhone|iPad/.test(ua),
    language: nav.language || null,
    timeZone: safeRead(() => Intl.DateTimeFormat().resolvedOptions().timeZone) || null,
    logicalProcessors:
      Number.isInteger(nav.hardwareConcurrency) && nav.hardwareConcurrency > 0
        ? nav.hardwareConcurrency
        : null,
    deviceMemoryGb:
      typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
        ? nav.deviceMemory
        : null,
    online: nav.onLine,
    screen: window.screen
      ? {
          width: window.screen.width,
          height: window.screen.height,
          pixelRatio: window.devicePixelRatio || 1,
        }
      : null,
  }
}

export async function getStorageInfo(): Promise<StorageInfo> {
  const result: StorageInfo = { usage: null, quota: null, persisted: null }
  if (!navigator.storage) return result

  try {
    if (typeof navigator.storage.estimate === 'function') {
      const estimate = await navigator.storage.estimate()
      if (typeof estimate.usage === 'number' && Number.isFinite(estimate.usage)) {
        result.usage = estimate.usage
      }
      if (typeof estimate.quota === 'number' && Number.isFinite(estimate.quota)) {
        result.quota = estimate.quota
      }
    }
    if (typeof navigator.storage.persisted === 'function') {
      result.persisted = await navigator.storage.persisted()
    }
  } catch {
    // Ignore storage API permission restrictions
  }

  return result
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let idx = 0
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024
    idx++
  }
  const decimals = idx === 0 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(decimals)} ${units[idx]}`
}

import { useEffect, useRef, useState } from 'react'
import { APP_REGISTRY } from '../../data/apps'
import { THEME_SETTINGS_KEY } from '../../hooks/useThemeSettings'
import { getStoredValue } from '../../storage/indexedDb'
import { loadDesktopLayout, loadTaskbarSettings } from '../../storage/shellSettings'
import type { ThemeSettings } from '../../types/os'
import {
  getRecentSystemLogs,
  logSystemEvent,
  subscribeSystemLogs,
  type SystemLogEntry,
} from '../../utils/devLogger'
import { initializeVfs, loadVfs } from '../../vfs/fileSystem'
import { VoxelScene, type BiomeMode } from './VoxelScene'

interface LaunchLoaderProps {
  biome: BiomeMode
  onComplete: () => void
}

interface StreamLogRow {
  key: string
  timestamp: string
  category: string
  message: string
  meta?: Record<string, unknown>
}

// 7x7 Minecraft terrain chunk generation order (center outward, just like world spawn)
const CHUNK_TILES: ReadonlyArray<{
  row: number
  col: number
  order: number
  color: string
  biomeHint: string
}> = Array.from({ length: 49 }, (_, index) => {
  const row = Math.floor(index / 7)
  const col = index % 7
  const dist = Math.abs(row - 3) + Math.abs(col - 3)
  const ringOrder = dist * 7 + ((row * 3 + col) % 7)

  let color = '#2f3542'
  let biomeHint = 'stone'
  if (dist === 0) {
    color = '#38bdf8'
    biomeHint = 'diamond'
  } else if (dist === 1) {
    color = '#4ade80'
    biomeHint = 'emerald'
  } else if (dist === 2) {
    color = (row + col) % 3 === 0 ? '#2563eb' : '#4ea832'
    biomeHint = (row + col) % 3 === 0 ? 'water' : 'grass'
  } else if (dist === 3) {
    color = (row * col) % 2 === 0 ? '#3f8c26' : '#634229'
    biomeHint = 'forest'
  } else if ((row + col) % 5 === 0) {
    color = '#f43f5e'
    biomeHint = 'redstone'
  }

  return { row, col, order: ringOrder, color, biomeHint }
})

const MAX_CHUNK_ORDER = Math.max(...CHUNK_TILES.map((tile) => tile.order))
const MIN_DISPLAY_MS = 700

function getCategoryColor(category: string): string {
  switch (category) {
    case 'BOOT':
    case 'SYS':
      return 'text-[#7ae856]'
    case 'HTTP':
      return 'text-[#93c5fd]'
    case 'API':
      return 'text-[#38bdf8]'
    case 'KERNEL':
      return 'text-[#fde047]'
    case 'VFS':
      return 'text-[#fb923c]'
    case 'SETTINGS':
      return 'text-[#c084fc]'
    case 'DESKTOP':
    case 'DOCK':
      return 'text-[#2dd4bf]'
    case 'SESSION':
    case 'APP':
      return 'text-[#f472b6]'
    default:
      return 'text-slate-300'
  }
}

function toStreamRow(entry: SystemLogEntry, prefix = 'client'): StreamLogRow {
  return {
    key: `${prefix}-${entry.id}`,
    timestamp: entry.timestamp,
    category: entry.category,
    message: entry.message,
    meta: entry.meta,
  }
}

function getResourceSeedRows(): StreamLogRow[] {
  if (typeof performance === 'undefined') return []
  const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
  return resources.slice(-24).map((res, index) => {
    let shortUrl = res.name
    try {
      const parsed = new URL(res.name)
      shortUrl = `${parsed.pathname}${parsed.search}`
    } catch {
      // Keep original URL string
    }
    const ms = Math.max(0, Math.round(res.duration))
    return {
      key: `res-${index}-${shortUrl}`,
      timestamp: new Date().toTimeString().slice(0, 8),
      category: 'HTTP',
      message: `"GET ${shortUrl} HTTP/1.1" ${res.transferSize === 0 ? 'cached' : `${res.transferSize}B`} (${ms}ms)`,
    }
  })
}

export function LaunchLoader({ biome, onComplete }: LaunchLoaderProps) {
  const [targetProgress, setTargetProgress] = useState(8)
  const [visualProgress, setVisualProgress] = useState(8)
  const [stageLabel, setStageLabel] = useState('Initializing NexOS runtime...')
  const [bootMs, setBootMs] = useState<number | null>(null)
  const [streamSource, setStreamSource] = useState<'vite-sse' | 'client'>(() =>
    import.meta.env.DEV ? 'vite-sse' : 'client',
  )
  const [logs, setLogs] = useState<StreamLogRow[]>(() =>
    import.meta.env.DEV
      ? getRecentSystemLogs().map((item) => toStreamRow(item))
      : [...getResourceSeedRows(), ...getRecentSystemLogs().map((item) => toStreamRow(item))],
  )

  const logBoxRef = useRef<HTMLDivElement | null>(null)
  const onCompleteRef = useRef(onComplete)
  const targetProgressRef = useRef(targetProgress)
  const bootDoneRef = useRef(false)

  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

  useEffect(() => {
    targetProgressRef.current = targetProgress
  }, [targetProgress])

  // Real-time log stream: connect to Vite dev server SSE in DEV, fallback cleanly to client ring buffer
  useEffect(() => {
    if (streamSource === 'vite-sse' && typeof EventSource !== 'undefined') {
      const seenServerIds = new Set<number>()
      let replacedWithServer = false
      const source = new EventSource('/__nexos/logs/stream')

      source.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as {
            id: number
            timestamp: string
            category: string
            message: string
            meta?: Record<string, unknown>
          }
          if (seenServerIds.has(parsed.id)) return
          seenServerIds.add(parsed.id)

          const row: StreamLogRow = {
            key: `sse-${parsed.id}`,
            timestamp: parsed.timestamp,
            category: parsed.category,
            message: parsed.message,
            meta: parsed.meta,
          }

          setLogs((prev) => {
            if (!replacedWithServer) {
              replacedWithServer = true
              return [row]
            }
            return [...prev.slice(-199), row]
          })
        } catch {
          // Ignore malformed SSE log frames
        }
      }

      source.onerror = () => {
        setStreamSource('client')
      }

      return () => {
        source.close()
      }
    }

    const unsubscribe = subscribeSystemLogs((entry) => {
      setLogs((prev) => [...prev.slice(-199), toStreamRow(entry)])
    })
    return unsubscribe
  }, [streamSource])

  // Keep terminal scrolled to latest real-time log line
  useEffect(() => {
    const box = logBoxRef.current
    if (box) {
      box.scrollTop = box.scrollHeight
    }
  }, [logs])

  // Allow instant skip with Space or Enter once boot tasks are running
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault()
        onCompleteRef.current()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  // Smooth real-time frame-rate interpolation + completion trigger once genuine tasks finish
  useEffect(() => {
    const startedAt = performance.now()
    let rafId = 0
    let finished = false

    const tick = (now: number) => {
      const target = targetProgressRef.current
      const elapsed = now - startedAt

      setVisualProgress((prev) => {
        const diff = target - prev
        if (Math.abs(diff) < 0.6) return target
        return prev + diff * 0.22
      })

      if (bootDoneRef.current && target >= 100 && elapsed >= MIN_DISPLAY_MS && !finished) {
        finished = true
        setVisualProgress(100)
        window.setTimeout(() => {
          onCompleteRef.current()
        }, 120)
        return
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(rafId)
  }, [])

  // Execute real asynchronous system boot tasks without fake sleeps
  useEffect(() => {
    let cancelled = false
    const totalBootStart = performance.now()

    async function runRealBoot() {
      // Yield one macrotask so StrictMode's simulated unmount cleans up before emitting telemetry
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
      if (cancelled) return

      setTargetProgress(16)
      setStageLabel('Probing kernel, IndexedDB & Web Locks...')
      logSystemEvent(
        'BOOT',
        `Starting NexOS v${__NEXOS_BUILD__.version} (${__NEXOS_BUILD__.mode})`,
      )

      // Task 1: Real browser storage quota & lock capability probe
      const storageStart = performance.now()
      const hasIdb = typeof indexedDB !== 'undefined'
      const hasLocks = typeof navigator !== 'undefined' && 'locks' in navigator
      let quotaDetail = ''
      if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
        try {
          const est = await navigator.storage.estimate()
          if (est.quota) {
            const usedMb = ((est.usage ?? 0) / (1024 * 1024)).toFixed(2)
            const quotaMb = Math.round(est.quota / (1024 * 1024))
            quotaDetail = ` quota=${usedMb}MB/${quotaMb}MB`
          }
        } catch {
          // Ignore estimate failures in restricted browsers
        }
      }
      if (cancelled) return
      const storageMs = Math.round(performance.now() - storageStart)
      logSystemEvent(
        'KERNEL',
        `IndexedDB=${hasIdb ? 'ready' : 'off'} WebLocks=${hasLocks ? 'ready' : 'fallback'}${quotaDetail} (${storageMs}ms)`,
      )

      setTargetProgress(42)
      setStageLabel('Mounting /home/nexos virtual filesystem...')

      // Task 2: Real IndexedDB VFS hydration
      const vfsStart = performance.now()
      await initializeVfs()
      if (cancelled) return
      const vfsTree = loadVfs()
      const vfsMs = Math.round(performance.now() - vfsStart)
      logSystemEvent(
        'VFS',
        `Mounted /home/nexos (${Object.keys(vfsTree).length} entries) (${vfsMs}ms)`,
      )

      setTargetProgress(74)
      setStageLabel('Hydrating theme, desktop layout & dock pins...')

      // Task 3: Real IndexedDB shell settings hydration
      const shellStart = performance.now()
      const [themeStored, layout, taskbar] = await Promise.all([
        getStoredValue<Partial<ThemeSettings>>(THEME_SETTINGS_KEY),
        loadDesktopLayout(),
        loadTaskbarSettings(),
      ])
      if (cancelled) return
      const shellMs = Math.round(performance.now() - shellStart)
      logSystemEvent(
        'SETTINGS',
        `theme=${themeStored?.theme ?? 'dark'} wallpaper=${themeStored?.wallpaper ?? 'emerald'} accent=${themeStored?.accent ?? 'teal'} (${shellMs}ms)`,
      )
      logSystemEvent(
        'DESKTOP',
        `Hydrated ${Object.keys(layout.iconPositions).length} icons & ${taskbar.pinnedAppIds.length} dock pins`,
      )

      setTargetProgress(92)
      setStageLabel('Verifying application registry & entering shell...')

      // Task 4: Real App Registry & total elapsed measurement
      const totalMs = Math.round(performance.now() - totalBootStart)
      setBootMs(totalMs)
      logSystemEvent(
        'APP',
        `Registered ${APP_REGISTRY.length} applications; real boot finished in ${totalMs}ms`,
      )
      logSystemEvent('SYS', 'Entering NexOS DesktopShell')

      bootDoneRef.current = true
      setTargetProgress(100)
      setStageLabel(`Ready in ${totalMs}ms — launching desktop...`)
    }

    void runRealBoot()
    return () => {
      cancelled = true
    }
  }, [])

  const roundedProgress = Math.min(100, Math.round(visualProgress))
  const activeThreshold = Math.ceil((roundedProgress / 100) * MAX_CHUNK_ORDER)

  return (
    <div className="relative flex h-screen w-screen flex-col items-center justify-center overflow-hidden px-4 py-6 text-slate-100">
      <VoxelScene biome={biome} dim />

      <div className="mc-panel relative z-20 flex w-full max-w-3xl flex-col gap-5 p-5 sm:p-6">
        {/* Top Row: Chunk Grid + Spinning Voxel Cube + Real-Time Progress */}
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
          <div className="flex shrink-0 items-center gap-4">
            <div className="mc-slot p-2">
              <div className="grid grid-cols-7 gap-1" aria-label="Terrain chunk loader">
                {CHUNK_TILES.map((tile) => {
                  const loaded = tile.order <= activeThreshold
                  return (
                    <div
                      key={`${tile.row}-${tile.col}`}
                      className="h-3.5 w-3.5 transition-all duration-150 sm:h-4 sm:w-4"
                      style={{
                        backgroundColor: loaded ? tile.color : '#11151d',
                        boxShadow: loaded
                          ? 'inset 1px 1px 0 rgba(255,255,255,0.28), inset -1px -1px 0 rgba(0,0,0,0.35)'
                          : 'inset 1px 1px 0 rgba(0,0,0,0.6)',
                        transform: loaded ? 'scale(1)' : 'scale(0.82)',
                      }}
                      title={tile.biomeHint}
                    />
                  )
                })}
              </div>
            </div>

            <div className="hidden sm:block">
              <div className="mc-cube-scene scale-75">
                <div className="mc-cube mc-cube-fast">
                  <div className="mc-cube-face mc-cube-top" />
                  <div className="mc-cube-face mc-cube-bottom" />
                  <div className="mc-cube-face mc-cube-side mc-cube-front" />
                  <div className="mc-cube-face mc-cube-side mc-cube-back" />
                  <div className="mc-cube-face mc-cube-side mc-cube-right" />
                  <div className="mc-cube-face mc-cube-side mc-cube-left" />
                </div>
              </div>
            </div>
          </div>

          <div className="w-full flex-1 space-y-2.5 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="mc-font-display text-sm tracking-wider text-white sm:text-base">
                BOOTING NEXOS...
              </h1>
              <span className="mc-font-ui text-xs font-bold text-[#7ae856]">
                {roundedProgress}%
              </span>
            </div>

            <p className="font-mono text-xs text-[#fde047]">{stageLabel}</p>

            {/* Segmented Minecraft Progress Bar */}
            <div className="h-5 w-full border-2 border-[#080a0e] bg-[#10131a] p-0.5">
              <div
                className="relative h-full bg-gradient-to-r from-[#367d22] via-[#57c838] to-[#7ae856]"
                style={{ width: `${roundedProgress}%` }}
              >
                <div className="absolute inset-x-0 top-0 h-1 bg-white/30" />
              </div>
            </div>

            <div className="flex items-center justify-between text-[10px]">
              <span className="mc-font-ui text-slate-400">
                {bootMs !== null ? `REALTIME BOOT: ${bootMs}ms` : 'LIVE STREAMING TELEMETRY'}
              </span>
              <button
                type="button"
                onClick={() => onCompleteRef.current()}
                className="mc-btn-stone mc-font-ui px-2.5 py-1 text-[10px]"
              >
                SKIP [SPACE]
              </button>
            </div>
          </div>
        </div>

        {/* Real-Time Terminal Stream Box */}
        <div className="mc-slot flex flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/10 bg-[#0d1117] px-3 py-1.5">
            <div className="mc-font-ui flex items-center gap-2 text-[10px] text-[#7ae856]">
              <span className="inline-block h-2 w-2 animate-pulse bg-[#7ae856]" />
              <span>
                {streamSource === 'vite-sse'
                  ? 'LIVE DEV TERMINAL (SSE /__nexos/logs/stream)'
                  : 'LIVE CLIENT TERMINAL'}
              </span>
            </div>
            <span className="font-mono text-[10px] text-slate-400">{logs.length} lines</span>
          </div>

          <div
            ref={logBoxRef}
            className="h-56 overflow-y-auto bg-[#090c11] p-3 font-mono text-[11px] leading-relaxed sm:h-64 sm:text-xs"
          >
            {logs.length === 0 ? (
              <div className="text-slate-500">Connecting to live system stream...</div>
            ) : (
              logs.map((entry) => (
                <div key={entry.key} className="break-all whitespace-pre-wrap">
                  <span className="text-slate-500">{entry.timestamp} </span>
                  {entry.category === 'HTTP' ? (
                    <span className={getCategoryColor('HTTP')}>{entry.message}</span>
                  ) : (
                    <>
                      <span className={`font-semibold ${getCategoryColor(entry.category)}`}>
                        [{entry.category}]
                      </span>{' '}
                      <span className="text-slate-200">{entry.message}</span>
                    </>
                  )}
                  {entry.meta && Object.keys(entry.meta).length > 0 && (
                    <span className="text-slate-400"> {JSON.stringify(entry.meta)}</span>
                  )}
                </div>
              ))
            )}
            <div className="mt-1 flex items-center gap-1 text-[#7ae856]">
              <span>&gt;</span>
              <span className="inline-block h-3.5 w-2 animate-pulse bg-[#7ae856]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { APP_REGISTRY } from '../data/apps'
import { getStoredValue, notifyStoredValueChanged, persistStoredValue } from '../storage/indexedDb'
import { WINDOW_LAYOUT_KEY } from '../storage/shellSettings'
import type { AppId, WindowInstance, WindowLayoutState } from '../types/os'

const DEFAULT_RECENT_APPS: AppId[] = ['terminal', 'file-explorer', 'notepad']

function sanitizeWindowLayout(raw: unknown): WindowLayoutState {
  if (!raw || typeof raw !== 'object') {
    return { windows: [], activeWindowId: null, recentAppIds: DEFAULT_RECENT_APPS }
  }
  const obj = raw as Record<string, unknown>
  const windows = Array.isArray(obj.windows)
    ? obj.windows.filter((w): w is WindowInstance => {
        if (!w || typeof w !== 'object') return false
        const win = w as Record<string, unknown>
        return (
          typeof win.id === 'string' &&
          typeof win.appId === 'string' &&
          APP_REGISTRY.some((app) => app.id === win.appId) &&
          typeof win.title === 'string' &&
          typeof win.x === 'number' &&
          typeof win.y === 'number' &&
          typeof win.width === 'number' &&
          typeof win.height === 'number' &&
          typeof win.minimized === 'boolean' &&
          typeof win.maximized === 'boolean' &&
          typeof win.zIndex === 'number'
        )
      })
    : []
  const activeWindowId =
    typeof obj.activeWindowId === 'string' && windows.some((w) => w.id === obj.activeWindowId)
      ? obj.activeWindowId
      : null
  const recentAppIds = Array.isArray(obj.recentAppIds)
    ? obj.recentAppIds.filter((id): id is AppId => APP_REGISTRY.some((app) => app.id === id))
    : DEFAULT_RECENT_APPS
  return {
    windows,
    activeWindowId,
    recentAppIds: recentAppIds.length > 0 ? recentAppIds : DEFAULT_RECENT_APPS,
  }
}

export function useWindowManager() {
  const [windows, setWindows] = useState<WindowInstance[]>([])
  const [activeWindowId, setActiveWindowId] = useState<string | null>(null)
  const [recentAppIds, setRecentAppIds] = useState<AppId[]>(DEFAULT_RECENT_APPS)
  const [layoutLoaded, setLayoutLoaded] = useState(false)
  const zCounterRef = useRef(20)

  const reloadWindowLayout = useCallback(async () => {
    const stored = await getStoredValue<unknown>(WINDOW_LAYOUT_KEY)
    const layout = sanitizeWindowLayout(stored)
    const maxZ = layout.windows.reduce((max, w) => Math.max(max, w.zIndex), 20)
    zCounterRef.current = maxZ
    setWindows(layout.windows)
    setActiveWindowId(layout.activeWindowId)
    setRecentAppIds(layout.recentAppIds)
    setLayoutLoaded(true)
  }, [])

  useEffect(() => {
    let active = true
    void getStoredValue<unknown>(WINDOW_LAYOUT_KEY)
      .then((stored) => {
        if (!active) return
        const layout = sanitizeWindowLayout(stored)
        const maxZ = layout.windows.reduce((max, w) => Math.max(max, w.zIndex), 20)
        zCounterRef.current = maxZ
        setWindows(layout.windows)
        setActiveWindowId(layout.activeWindowId)
        setRecentAppIds(layout.recentAppIds)
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLayoutLoaded(true)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!layoutLoaded) return
    const layout: WindowLayoutState = { windows, activeWindowId, recentAppIds }
    persistStoredValue(WINDOW_LAYOUT_KEY, layout, () =>
      notifyStoredValueChanged(WINDOW_LAYOUT_KEY),
    )
  }, [windows, activeWindowId, recentAppIds, layoutLoaded])

  const openApp = useCallback((appId: AppId, filePath?: string) => {
    const app = APP_REGISTRY.find((item) => item.id === appId)
    if (!app) return

    setRecentAppIds((prev) => [appId, ...prev.filter((id) => id !== appId)].slice(0, 6))

    setWindows((prev) => {
      const existing = prev.find((w) =>
        w.appId === appId && (appId !== 'notepad' || w.filePath === filePath),
      )
      const nextZ = ++zCounterRef.current

      if (existing) {
        setActiveWindowId(existing.id)
        return prev.map((w) =>
          w.id === existing.id
            ? { ...w, minimized: false, zIndex: nextZ, filePath, title: filePath ? filePath.split('/').pop() ?? app.name : app.name }
            : w,
        )
      }

      const cascade = (prev.length % 6) * 26
      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280
      const viewportH = typeof window !== 'undefined' ? window.innerHeight : 720
      const width = Math.min(app.defaultSize.width, Math.max(320, viewportW - 48))
      const height = Math.min(app.defaultSize.height, Math.max(240, viewportH - 96))
      const x = Math.max(24, Math.round((viewportW - width) / 2) + cascade - 40)
      const y = Math.max(20, Math.round((viewportH - 52 - height) / 2) + cascade - 20)

      const created: WindowInstance = {
        id: `${appId}-${Date.now()}`,
        appId: app.id,
        title: filePath ? filePath.split('/').pop() ?? app.name : app.name,
        filePath,
        icon: app.icon,
        x,
        y,
        width,
        height,
        minimized: false,
        maximized: false,
        zIndex: nextZ,
      }
      setActiveWindowId(created.id)
      return [...prev, created]
    })
  }, [])

  const focusWindow = useCallback((windowId: string) => {
    const nextZ = ++zCounterRef.current
    setActiveWindowId(windowId)
    setWindows((prev) =>
      prev.map((w) => (w.id === windowId ? { ...w, minimized: false, zIndex: nextZ } : w)),
    )
  }, [])

  const toggleTaskbarWindow = useCallback(
    (windowId: string) => {
      setWindows((prev) => {
        const target = prev.find((w) => w.id === windowId)
        if (!target) return prev

        if (!target.minimized && activeWindowId === windowId) {
          setActiveWindowId(null)
          return prev.map((w) => (w.id === windowId ? { ...w, minimized: true } : w))
        }

        const nextZ = ++zCounterRef.current
        setActiveWindowId(windowId)
        return prev.map((w) =>
          w.id === windowId ? { ...w, minimized: false, zIndex: nextZ } : w,
        )
      })
    },
    [activeWindowId],
  )

  const minimizeWindow = useCallback((windowId: string) => {
    setWindows((prev) => prev.map((w) => (w.id === windowId ? { ...w, minimized: true } : w)))
    setActiveWindowId((prev) => (prev === windowId ? null : prev))
  }, [])

  const toggleMaximizeWindow = useCallback((windowId: string) => {
    const nextZ = ++zCounterRef.current
    setActiveWindowId(windowId)
    setWindows((prev) =>
      prev.map((w) =>
        w.id === windowId ? { ...w, maximized: !w.maximized, zIndex: nextZ } : w,
      ),
    )
  }, [])

  const moveWindow = useCallback((windowId: string, x: number, y: number) => {
    setWindows((prev) =>
      prev.map((w) => (w.id === windowId && !w.maximized ? { ...w, x, y } : w)),
    )
  }, [])

  const resizeWindow = useCallback(
    (windowId: string, x: number, y: number, width: number, height: number) => {
      setWindows((prev) =>
        prev.map((w) =>
          w.id === windowId && !w.maximized ? { ...w, x, y, width, height } : w,
        ),
      )
    },
    [],
  )

  const closeWindow = useCallback((windowId: string) => {
    setWindows((prev) => prev.filter((w) => w.id !== windowId))
    setActiveWindowId((prev) => (prev === windowId ? null : prev))
  }, [])

  return {
    windows,
    activeWindowId,
    recentAppIds,
    openApp,
    focusWindow,
    toggleTaskbarWindow,
    minimizeWindow,
    toggleMaximizeWindow,
    moveWindow,
    resizeWindow,
    closeWindow,
    reloadWindowLayout,
  }
}

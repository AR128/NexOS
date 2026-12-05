import { useCallback, useEffect, useRef, useState } from 'react'
import { APP_REGISTRY } from '../data/apps'
import { getStoredValue, notifyStoredValueChanged, persistStoredValue } from '../storage/indexedDb'
import { WINDOW_LAYOUT_KEY } from '../storage/shellSettings'
import type { AppId, WindowInstance, WindowLayoutState } from '../types/os'
import { logSystemEvent } from '../utils/devLogger'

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
  const windowsRef = useRef<WindowInstance[]>(windows)

  useEffect(() => {
    windowsRef.current = windows
  }, [windows])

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

    const existingNow = windowsRef.current.find((w) =>
      w.appId === appId && (appId !== 'notepad' || w.filePath === filePath),
    )
    if (existingNow) {
      logSystemEvent(
        'APP',
        `${existingNow.minimized ? 'RESTORE' : 'FOCUS'} ${app.id} (${filePath ?? app.name})`,
      )
    } else {
      logSystemEvent('APP', `OPEN ${app.id} (${filePath ?? app.name})`)
    }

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

      const cascade = (prev.length % 5) * 18
      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280
      const viewportH = typeof window !== 'undefined' ? window.innerHeight : 720
      const workspaceH = Math.max(280, viewportH - 36)
      const width = Math.max(320, Math.min(viewportW - 32, Math.round(viewportW * 0.92)))
      const height = Math.max(240, Math.min(workspaceH - 28, Math.round(workspaceH * 0.92)))
      const maxX = Math.max(12, viewportW - width - 12)
      const maxY = Math.max(12, workspaceH - height - 12)
      const baseX = Math.round((viewportW - width) / 2)
      const baseY = Math.round((workspaceH - height) / 2)
      const x = Math.min(maxX, Math.max(12, baseX + (prev.length > 0 ? cascade - 16 : 0)))
      const y = Math.min(maxY, Math.max(12, baseY + (prev.length > 0 ? cascade - 16 : 0)))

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
    const target = windowsRef.current.find((w) => w.id === windowId)
    if (target && target.minimized) {
      logSystemEvent('APP', `RESTORE ${target.appId} (${target.title})`)
    }
    const nextZ = ++zCounterRef.current
    setActiveWindowId(windowId)
    setWindows((prev) =>
      prev.map((w) => (w.id === windowId ? { ...w, minimized: false, zIndex: nextZ } : w)),
    )
  }, [])

  const toggleTaskbarWindow = useCallback(
    (windowId: string) => {
      const targetNow = windowsRef.current.find((w) => w.id === windowId)
      if (targetNow) {
        if (!targetNow.minimized && activeWindowId === windowId) {
          logSystemEvent('APP', `MINIMIZE ${targetNow.appId} (${targetNow.title})`)
        } else {
          logSystemEvent(
            'APP',
            `${targetNow.minimized ? 'RESTORE' : 'FOCUS'} ${targetNow.appId} (${targetNow.title})`,
          )
        }
      }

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
    const target = windowsRef.current.find((w) => w.id === windowId)
    if (target) logSystemEvent('APP', `MINIMIZE ${target.appId} (${target.title})`)
    setWindows((prev) => prev.map((w) => (w.id === windowId ? { ...w, minimized: true } : w)))
    setActiveWindowId((prev) => (prev === windowId ? null : prev))
  }, [])

  const toggleMaximizeWindow = useCallback((windowId: string) => {
    const target = windowsRef.current.find((w) => w.id === windowId)
    if (target) {
      logSystemEvent(
        'APP',
        `${target.maximized ? 'UNMAXIMIZE' : 'MAXIMIZE'} ${target.appId} (${target.title})`,
      )
    }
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
    const target = windowsRef.current.find((w) => w.id === windowId)
    if (target) logSystemEvent('APP', `CLOSE ${target.appId} (${target.title})`)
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

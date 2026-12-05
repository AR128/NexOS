import { useCallback, useRef, useState } from 'react'
import { APP_REGISTRY } from '../data/apps'
import type { AppId, WindowInstance } from '../types/os'

export function useWindowManager() {
  const [windows, setWindows] = useState<WindowInstance[]>([])
  const [activeWindowId, setActiveWindowId] = useState<string | null>(null)
  const [recentAppIds, setRecentAppIds] = useState<AppId[]>(['terminal', 'file-explorer', 'notepad'])
  const zCounterRef = useRef(20)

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
  }
}

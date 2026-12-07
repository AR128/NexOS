import { useCallback, useEffect, useState } from 'react'
import {
  notifyStorageFailure,
  notifyStoredValueChanged,
  persistStoredValue,
  subscribeToStoredValue,
} from '../storage/indexedDb'
import { DESKTOP_LAYOUT_KEY, loadDesktopLayout } from '../storage/shellSettings'
import type { DesktopAppShortcut } from '../types/os'
import { logSystemEvent } from '../utils/devLogger'

export interface GridCell {
  col: number
  row: number
}

export type DesktopLayoutMap = Partial<Record<string, GridCell>>

export function useDesktopLayout() {
  const [layout, setLayout] = useState<DesktopLayoutMap>({})
  const [hiddenItems, setHiddenItems] = useState<string[]>([])
  const [appShortcuts, setAppShortcuts] = useState<DesktopAppShortcut[]>([])
  const [isLoaded, setIsLoaded] = useState(false)

  useEffect(() => {
    let active = true
    const load = () =>
      loadDesktopLayout()
        .then((stored) => {
          if (!active) return
          setLayout(stored.iconPositions)
          setHiddenItems(stored.hiddenItems ?? [])
          setAppShortcuts(stored.appShortcuts ?? [])
        })
        .catch((error: unknown) => notifyStorageFailure(error))
        .finally(() => {
          if (active) setIsLoaded(true)
        })

    void load()
    const unsubscribe = subscribeToStoredValue(DESKTOP_LAYOUT_KEY, () => {
      void load()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const updatePositions = useCallback(
    (updates: DesktopLayoutMap) => {
      setLayout((prev) => {
        const next = { ...prev, ...updates }
        persistStoredValue(
          DESKTOP_LAYOUT_KEY,
          { iconPositions: next, hiddenItems, appShortcuts },
          () => notifyStoredValueChanged(DESKTOP_LAYOUT_KEY),
        )
        return next
      })
      logSystemEvent('DESKTOP', `MOVED ${Object.keys(updates).join(', ')}`)
    },
    [appShortcuts, hiddenItems],
  )

  const resetLayout = useCallback(() => {
    setLayout({})
    persistStoredValue(
      DESKTOP_LAYOUT_KEY,
      { iconPositions: {}, hiddenItems, appShortcuts },
      () => notifyStoredValueChanged(DESKTOP_LAYOUT_KEY),
    )
    logSystemEvent('DESKTOP', 'RESET_LAYOUT')
  }, [appShortcuts, hiddenItems])

  const addAppShortcut = useCallback((shortcut: DesktopAppShortcut, position: GridCell) => {
    setAppShortcuts((prev) => {
      if (prev.some((item) => item.id === shortcut.id)) return prev
      const nextShortcuts = [...prev, shortcut]
      const nextLayout = { ...layout, [shortcut.id]: position }
      setLayout(nextLayout)
      persistStoredValue(
        DESKTOP_LAYOUT_KEY,
        { iconPositions: nextLayout, hiddenItems, appShortcuts: nextShortcuts },
        () => notifyStoredValueChanged(DESKTOP_LAYOUT_KEY),
      )
      return nextShortcuts
    })
    logSystemEvent('DESKTOP', `ADDED ${shortcut.appId} SHORTCUT`)
  }, [hiddenItems, layout])

  const hideItem = useCallback((id: string) => {
    setHiddenItems((prev) => {
      if (prev.includes(id)) return prev
      const next = [...prev, id]
      persistStoredValue(
        DESKTOP_LAYOUT_KEY,
        { iconPositions: layout, hiddenItems: next, appShortcuts },
        () => notifyStoredValueChanged(DESKTOP_LAYOUT_KEY),
      )
      return next
    })
  }, [appShortcuts, layout])

  const restoreHiddenItems = useCallback(() => {
    setHiddenItems([])
    persistStoredValue(
      DESKTOP_LAYOUT_KEY,
      { iconPositions: layout, hiddenItems: [], appShortcuts },
      () => notifyStoredValueChanged(DESKTOP_LAYOUT_KEY),
    )
  }, [appShortcuts, layout])

  return {
    layout,
    hiddenItems,
    appShortcuts,
    isLoaded,
    updatePositions,
    addAppShortcut,
    resetLayout,
    hideItem,
    restoreHiddenItems,
  }
}

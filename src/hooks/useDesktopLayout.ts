import { useCallback, useEffect, useState } from 'react'
import {
  getStoredValue,
  notifyStorageFailure,
  notifyStoredValueChanged,
  persistStoredValue,
  subscribeToStoredValue,
} from '../storage/indexedDb'
import type { AppId } from '../types/os'
import { logSystemEvent } from '../utils/devLogger'

export interface GridCell {
  col: number
  row: number
}

export type DesktopLayoutMap = Partial<Record<AppId, GridCell>>

const DESKTOP_LAYOUT_KEY = 'nexos:desktop-layout'

export function useDesktopLayout() {
  const [layout, setLayout] = useState<DesktopLayoutMap>({})
  const [isLoaded, setIsLoaded] = useState(false)

  useEffect(() => {
    let active = true
    const load = () =>
      getStoredValue<DesktopLayoutMap | { iconPositions?: DesktopLayoutMap }>(DESKTOP_LAYOUT_KEY)
        .then((stored) => {
          if (active && stored && typeof stored === 'object') {
            const nextLayout =
              'iconPositions' in stored &&
              stored.iconPositions &&
              typeof stored.iconPositions === 'object'
                ? stored.iconPositions
                : (stored as DesktopLayoutMap)
            setLayout(nextLayout)
          }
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

  const saveLayout = useCallback((nextLayout: DesktopLayoutMap) => {
    setLayout(nextLayout)
    persistStoredValue(DESKTOP_LAYOUT_KEY, nextLayout, () =>
      notifyStoredValueChanged(DESKTOP_LAYOUT_KEY),
    )
  }, [])

  const updatePositions = useCallback(
    (updates: DesktopLayoutMap) => {
      setLayout((prev) => {
        const next = { ...prev, ...updates }
        persistStoredValue(DESKTOP_LAYOUT_KEY, next, () =>
          notifyStoredValueChanged(DESKTOP_LAYOUT_KEY),
        )
        return next
      })
      logSystemEvent('DESKTOP', `MOVED ${Object.keys(updates).join(', ')}`)
    },
    [],
  )

  const resetLayout = useCallback(() => {
    saveLayout({})
    logSystemEvent('DESKTOP', 'RESET_LAYOUT')
  }, [saveLayout])

  return {
    layout,
    isLoaded,
    updatePositions,
    resetLayout,
  }
}

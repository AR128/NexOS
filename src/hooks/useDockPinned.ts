import { useCallback, useEffect, useState } from 'react'
import { APP_REGISTRY } from '../data/apps'
import {
  getStoredValue,
  notifyStorageFailure,
  notifyStoredValueChanged,
  persistStoredValue,
  subscribeToStoredValue,
} from '../storage/indexedDb'
import type { AppId } from '../types/os'
import { logSystemEvent } from '../utils/devLogger'

const DOCK_PINNED_KEY = 'nexos:dock-pinned'
const DEFAULT_DOCK_PINNED: AppId[] = [
  'terminal',
  'file-explorer',
  'notepad',
  'calculator',
  'calendar',
  'settings',
]

function sanitizePinnedIds(raw: unknown): AppId[] {
  if (!Array.isArray(raw)) return DEFAULT_DOCK_PINNED
  const validIds = new Set(APP_REGISTRY.map((a) => a.id))
  const seen = new Set<AppId>()
  const result: AppId[] = []
  for (const item of raw) {
    if (typeof item === 'string' && validIds.has(item as AppId) && !seen.has(item as AppId)) {
      seen.add(item as AppId)
      result.push(item as AppId)
    }
  }
  return result
}

export function useDockPinned() {
  const [pinnedIds, setPinnedIds] = useState<AppId[]>(DEFAULT_DOCK_PINNED)

  useEffect(() => {
    let active = true
    const load = () =>
      getStoredValue<unknown>(DOCK_PINNED_KEY)
        .then((stored) => {
          if (active && stored !== undefined) {
            setPinnedIds(sanitizePinnedIds(stored))
          }
        })
        .catch((error: unknown) => notifyStorageFailure(error))

    void load()
    const unsubscribe = subscribeToStoredValue(DOCK_PINNED_KEY, () => {
      void load()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const persist = useCallback((next: AppId[]) => {
    persistStoredValue(DOCK_PINNED_KEY, next, () =>
      notifyStoredValueChanged(DOCK_PINNED_KEY),
    )
  }, [])

  const pinApp = useCallback(
    (appId: AppId) => {
      setPinnedIds((prev) => {
        if (prev.includes(appId)) return prev
        const next = [...prev, appId]
        persist(next)
        logSystemEvent('DOCK', `PIN ${appId}`)
        return next
      })
    },
    [persist],
  )

  const unpinApp = useCallback(
    (appId: AppId) => {
      setPinnedIds((prev) => {
        if (!prev.includes(appId)) return prev
        const next = prev.filter((id) => id !== appId)
        persist(next)
        logSystemEvent('DOCK', `UNPIN ${appId}`)
        return next
      })
    },
    [persist],
  )

  const togglePinApp = useCallback(
    (appId: AppId) => {
      setPinnedIds((prev) => {
        const exists = prev.includes(appId)
        const next = exists ? prev.filter((id) => id !== appId) : [...prev, appId]
        persist(next)
        logSystemEvent('DOCK', `${exists ? 'UNPIN' : 'PIN'} ${appId}`)
        return next
      })
    },
    [persist],
  )

  const reorderPinnedApp = useCallback(
    (fromAppId: AppId, toAppId: AppId) => {
      if (fromAppId === toAppId) return
      setPinnedIds((prev) => {
        const fromIdx = prev.indexOf(fromAppId)
        const toIdx = prev.indexOf(toAppId)
        if (fromIdx === -1 || toIdx === -1) return prev
        const next = [...prev]
        const [moved] = next.splice(fromIdx, 1)
        next.splice(toIdx, 0, moved)
        persist(next)
        logSystemEvent('DOCK', `REORDER ${fromAppId} -> index ${toIdx}`)
        return next
      })
    },
    [persist],
  )

  const resetPinned = useCallback(() => {
    setPinnedIds(DEFAULT_DOCK_PINNED)
    persist(DEFAULT_DOCK_PINNED)
    logSystemEvent('DOCK', 'RESET_PINS')
  }, [persist])

  return {
    pinnedIds,
    pinApp,
    unpinApp,
    togglePinApp,
    reorderPinnedApp,
    resetPinned,
  }
}

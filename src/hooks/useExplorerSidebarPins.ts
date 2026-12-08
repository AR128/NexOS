import { useCallback, useEffect, useState } from 'react'
import {
  getStoredValue,
  notifyStorageFailure,
  notifyStoredValueChanged,
  persistStoredValue,
  subscribeToStoredValue,
} from '../storage/indexedDb'
import { getBaseName, TRASH_DIR } from '../vfs/fileSystem'

export interface PinnedLocation {
  path: string
  label?: string
}

const EXPLORER_PINS_KEY = 'nexos:explorer-pinned-dirs'

export const DEFAULT_PINNED_LOCATIONS: PinnedLocation[] = [
  { path: '/home/nexos', label: 'Home' },
  { path: '/home/nexos/Desktop' },
  { path: '/home/nexos/Documents' },
  { path: '/home/nexos/Downloads' },
  { path: '/home/nexos/Projects' },
  { path: TRASH_DIR, label: 'Trash' },
]

function sanitizePinnedLocations(raw: unknown): PinnedLocation[] {
  if (!Array.isArray(raw)) return DEFAULT_PINNED_LOCATIONS
  const seen = new Set<string>()
  const result: PinnedLocation[] = []

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const candidate = item as { path?: unknown; label?: unknown }
    if (typeof candidate.path !== 'string' || !candidate.path.startsWith('/')) continue
    if (seen.has(candidate.path)) continue
    seen.add(candidate.path)
    const label =
      typeof candidate.label === 'string' && candidate.label.trim()
        ? candidate.label.trim()
        : undefined
    result.push(label ? { path: candidate.path, label } : { path: candidate.path })
  }

  return result
}

export function getLocationLabel(location: PinnedLocation): string {
  if (location.label) return location.label
  if (location.path === '/') return 'Root'
  if (location.path === '/home/nexos') return 'Home'
  if (location.path === TRASH_DIR) return 'Trash'
  return getBaseName(location.path)
}

export function getLocationIcon(path: string): 'nexos' | 'trash' | 'folder' {
  if (path === '/home/nexos') return 'nexos'
  if (path === TRASH_DIR) return 'trash'
  return 'folder'
}

export function useExplorerSidebarPins() {
  const [pinnedLocations, setPinnedLocations] = useState<PinnedLocation[]>(
    DEFAULT_PINNED_LOCATIONS,
  )

  useEffect(() => {
    let active = true
    const load = () =>
      getStoredValue<unknown>(EXPLORER_PINS_KEY)
        .then((stored) => {
          if (active && stored !== undefined) {
            setPinnedLocations(sanitizePinnedLocations(stored))
          }
        })
        .catch((error: unknown) => notifyStorageFailure(error))

    void load()
    const unsubscribe = subscribeToStoredValue(EXPLORER_PINS_KEY, () => {
      void load()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const persist = useCallback((next: PinnedLocation[]) => {
    persistStoredValue(EXPLORER_PINS_KEY, next, () =>
      notifyStoredValueChanged(EXPLORER_PINS_KEY),
    )
  }, [])

  const isPinned = useCallback(
    (path: string) => pinnedLocations.some((item) => item.path === path),
    [pinnedLocations],
  )

  const pinLocation = useCallback(
    (path: string, label?: string) => {
      setPinnedLocations((prev) => {
        if (prev.some((item) => item.path === path)) return prev
        const nextItem: PinnedLocation = label?.trim()
          ? { path, label: label.trim() }
          : { path }
        const next = [...prev, nextItem]
        persist(next)
        return next
      })
    },
    [persist],
  )

  const unpinLocation = useCallback(
    (path: string) => {
      setPinnedLocations((prev) => {
        if (!prev.some((item) => item.path === path)) return prev
        const next = prev.filter((item) => item.path !== path)
        persist(next)
        return next
      })
    },
    [persist],
  )

  const togglePinLocation = useCallback(
    (path: string, label?: string) => {
      setPinnedLocations((prev) => {
        const exists = prev.some((item) => item.path === path)
        const next = exists
          ? prev.filter((item) => item.path !== path)
          : [...prev, label?.trim() ? { path, label: label.trim() } : { path }]
        persist(next)
        return next
      })
    },
    [persist],
  )

  const renameLocationLabel = useCallback(
    (path: string, label: string) => {
      const trimmed = label.trim()
      setPinnedLocations((prev) => {
        const next = prev.map((item) =>
          item.path === path
            ? trimmed
              ? { path: item.path, label: trimmed }
              : { path: item.path }
            : item,
        )
        persist(next)
        return next
      })
    },
    [persist],
  )

  const moveLocation = useCallback(
    (path: string, direction: -1 | 1) => {
      setPinnedLocations((prev) => {
        const index = prev.findIndex((item) => item.path === path)
        const targetIndex = index + direction
        if (index < 0 || targetIndex < 0 || targetIndex >= prev.length) return prev
        const next = [...prev]
        const [moved] = next.splice(index, 1)
        next.splice(targetIndex, 0, moved)
        persist(next)
        return next
      })
    },
    [persist],
  )

  const reorderLocation = useCallback(
    (fromPath: string, toPath: string) => {
      if (fromPath === toPath) return
      setPinnedLocations((prev) => {
        const fromIndex = prev.findIndex((item) => item.path === fromPath)
        const toIndex = prev.findIndex((item) => item.path === toPath)
        if (fromIndex < 0 || toIndex < 0) return prev
        const next = [...prev]
        const [moved] = next.splice(fromIndex, 1)
        next.splice(toIndex, 0, moved)
        persist(next)
        return next
      })
    },
    [persist],
  )

  const resetPinnedLocations = useCallback(() => {
    setPinnedLocations(DEFAULT_PINNED_LOCATIONS)
    persist(DEFAULT_PINNED_LOCATIONS)
  }, [persist])

  return {
    pinnedLocations,
    isPinned,
    pinLocation,
    unpinLocation,
    togglePinLocation,
    renameLocationLabel,
    moveLocation,
    reorderLocation,
    resetPinnedLocations,
  }
}

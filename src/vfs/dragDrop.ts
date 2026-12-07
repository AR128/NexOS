import { APP_REGISTRY } from '../data/apps'
import type { AppId } from '../types/os'

export const VFS_DRAG_DATA_TYPE = 'application/x-nexos-vfs-paths'
export const APP_SHORTCUT_DRAG_DATA_TYPE = 'application/x-nexos-app-shortcut'

export interface VfsDragPayload {
  source: 'desktop' | 'explorer'
  paths: string[]
}

export function writeAppShortcutDragPayload(dataTransfer: DataTransfer, appId: AppId): void {
  dataTransfer.setData(APP_SHORTCUT_DRAG_DATA_TYPE, appId)
  dataTransfer.effectAllowed = 'copy'
}

export function readAppShortcutDragPayload(dataTransfer: DataTransfer): AppId | null {
  const appId = dataTransfer.getData(APP_SHORTCUT_DRAG_DATA_TYPE)
  return APP_REGISTRY.find((app) => app.id === appId)?.id ?? null
}

export function hasAppShortcutDragPayload(dataTransfer: DataTransfer): boolean {
  return Array.from(dataTransfer.types).includes(APP_SHORTCUT_DRAG_DATA_TYPE)
}

export function hasVfsDragPayload(dataTransfer: DataTransfer): boolean {
  return Array.from(dataTransfer.types).includes(VFS_DRAG_DATA_TYPE)
}

export function writeVfsDragPayload(dataTransfer: DataTransfer, payload: VfsDragPayload): void {
  dataTransfer.setData(VFS_DRAG_DATA_TYPE, JSON.stringify(payload))
  dataTransfer.effectAllowed = 'move'
}

export function readVfsDragPayload(dataTransfer: DataTransfer): VfsDragPayload | null {
  const raw = dataTransfer.getData(VFS_DRAG_DATA_TYPE)
  if (!raw) return null

  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return null
    const payload = value as Record<string, unknown>
    if (
      (payload.source !== 'desktop' && payload.source !== 'explorer') ||
      !Array.isArray(payload.paths) ||
      payload.paths.length === 0 ||
      !payload.paths.every(
        (path): path is string => typeof path === 'string' && path.startsWith('/'),
      )
    ) return null
    return { source: payload.source, paths: payload.paths }
  } catch {
    return null
  }
}

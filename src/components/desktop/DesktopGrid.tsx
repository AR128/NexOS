import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent } from 'react'
import { APP_REGISTRY, DESKTOP_APPS } from '../../data/apps'
import type { DesktopLayoutMap, GridCell } from '../../hooks/useDesktopLayout'
import type { AppDefinition, AppId, ContextMenuItem, DesktopAppShortcut, IconName } from '../../types/os'
import { notifyStorageFailure, subscribeToStoredValue } from '../../storage/indexedDb'
import {
  hasAppShortcutDragPayload,
  hasVfsDragPayload,
  readAppShortcutDragPayload,
  readVfsDragPayload,
  writeVfsDragPayload,
} from '../../vfs/dragDrop'
import { DialogBox, type DialogKind } from '../common/DialogBox'
import {
  createDirectory,
  createFile,
  getAvailableFileName,
  getDirectChildren,
  getParentPath,
  HOME_DIR,
  loadVfs,
  movePath,
  moveToTrash,
  refreshVfs,
  renamePath,
  VFS_STORAGE_KEY,
  type VfsNode,
  type VfsTree,
} from '../../vfs/fileSystem'
import { ContextMenu } from '../common/ContextMenu'
import { DesktopIcon } from './DesktopIcon'

interface DesktopGridProps {
  showLabels: boolean
  showIcons: boolean
  layout: DesktopLayoutMap
  hiddenItems: string[]
  appShortcuts: DesktopAppShortcut[]
  dockPinnedIds: AppId[]
  onUpdateLayout: (updates: DesktopLayoutMap) => void
  onAddAppShortcut: (shortcut: DesktopAppShortcut, position: GridCell) => void
  onResetLayout: () => void
  onTogglePinApp: (appId: AppId) => void
  onOpenApp: (appId: AppId) => void
  onOpenFile: (path: string, node: VfsNode) => void
  onHideItem: (id: string) => void
  onRestoreHiddenItems: () => void
  confirmBeforeDelete: boolean
  onToggleLabels: () => void
  onToggleTheme: () => void
  onCycleWallpaper: () => void
}

interface MarqueeBox {
  startX: number
  startY: number
  currentX: number
  currentY: number
}

interface DragState {
  startX: number
  startY: number
  dx: number
  dy: number
  active: boolean
  ids: string[]
  origins: Partial<Record<string, { left: number; top: number; col: number; row: number }>>
}

interface DesktopItem {
  id: string
  name: string
  icon: IconName
  app?: AppDefinition
  path?: string
  node?: VfsNode
  desktopPosition?: { col: number; row: number }
}

const BASE_CELL_WIDTH = 96
const CELL_HEIGHT = 96
const GRID_INSET = 20
const ICON_WIDTH = 84
const ICON_HEIGHT = 88
const BASE_GAP_X = BASE_CELL_WIDTH - ICON_WIDTH

function cellKey(col: number, row: number): string {
  return `${col}:${row}`
}

function clampCell(col: number, row: number, maxCols: number, maxRows: number): GridCell {
  return {
    col: Math.max(0, Math.min(maxCols - 1, Math.round(col))),
    row: Math.max(0, Math.min(maxRows - 1, Math.round(row))),
  }
}

function findNearestFreeCell(
  targetCol: number,
  targetRow: number,
  maxCols: number,
  maxRows: number,
  occupied: Set<string>,
): GridCell {
  const start = clampCell(targetCol, targetRow, maxCols, maxRows)
  if (!occupied.has(cellKey(start.col, start.row))) return start

  const maxRadius = Math.max(maxCols, maxRows)
  for (let radius = 1; radius <= maxRadius; radius++) {
    let best: GridCell | null = null
    let bestDist = Infinity
    for (let dc = -radius; dc <= radius; dc++) {
      for (let dr = -radius; dr <= radius; dr++) {
        if (Math.abs(dc) !== radius && Math.abs(dr) !== radius) continue
        const c = start.col + dc
        const r = start.row + dr
        if (c < 0 || c >= maxCols || r < 0 || r >= maxRows) continue
        if (occupied.has(cellKey(c, r))) continue
        const dist = dc * dc + dr * dr
        if (dist < bestDist) {
          bestDist = dist
          best = { col: c, row: r }
        }
      }
    }
    if (best) return best
  }
  return start
}

export function DesktopGrid({
  showLabels,
  showIcons,
  layout,
  hiddenItems,
  appShortcuts,
  dockPinnedIds,
  onUpdateLayout,
  onAddAppShortcut,
  onResetLayout,
  onTogglePinApp,
  onOpenApp,
  onOpenFile,
  onHideItem,
  onRestoreHiddenItems,
  confirmBeforeDelete,
  onToggleLabels,
  onToggleTheme,
  onCycleWallpaper,
}: DesktopGridProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const suppressClickRef = useRef(false)
  const [vfsTree, setVfsTree] = useState<VfsTree>(() => loadVfs())

  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }))
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [marquee, setMarquee] = useState<MarqueeBox | null>(null)
  const [dragState, setDragState] = useState<DragState | null>(null)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    items: ContextMenuItem[]
  } | null>(null)
  const [dialog, setDialog] = useState<{
    open: boolean
    kind: DialogKind
    title: string
    message?: string
    defaultValue?: string
    confirmLabel?: string
    onConfirm: (value?: string) => void
  }>({
    open: false,
    kind: 'message',
    title: '',
    onConfirm: () => undefined,
  })

  const closeDialog = () => setDialog((current) => ({ ...current, open: false }))

  useEffect(() => {
    const handleResize = () =>
      setViewportSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    let active = true
    const refresh = () => {
      void refreshVfs()
        .then((tree) => {
          if (active) setVfsTree(tree)
        })
        .catch(notifyStorageFailure)
    }
    const unsubscribe = subscribeToStoredValue(VFS_STORAGE_KEY, refresh)
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const desktopItems = useMemo<DesktopItem[]>(() => {
    const apps: DesktopItem[] = DESKTOP_APPS.map((app) => ({
      id: app.id,
      name: app.name,
      icon: app.icon,
      app,
      desktopPosition: app.desktopPosition,
    }))
    const shortcutApps: DesktopItem[] = appShortcuts.flatMap((shortcut) => {
      const app = APP_REGISTRY.find((candidate) => candidate.id === shortcut.appId)
      return app
        ? [{ id: shortcut.id, name: app.name, icon: app.icon, app }]
        : []
    })
    const files: DesktopItem[] = getDirectChildren(vfsTree, `${HOME_DIR}/Desktop`).map(
      (entry, index) => ({
        id: `file:${entry.path}`,
        name: entry.name,
        icon: entry.node.type === 'dir' ? 'folder' : 'notepad',
        path: entry.path,
        node: entry.node,
        desktopPosition: { col: 0, row: index },
      }),
    )
    return [...apps, ...shortcutApps, ...files].filter((item) => !hiddenItems.includes(item.id))
  }, [appShortcuts, hiddenItems, vfsTree])

  const gridMetrics = useMemo(() => {
    const usableWidth = Math.max(ICON_WIDTH, viewportSize.width - GRID_INSET * 2)
    const usableHeight = Math.max(ICON_HEIGHT, viewportSize.height - 96 - GRID_INSET * 2)
    const maxCols = Math.max(2, Math.floor((usableWidth + BASE_GAP_X) / BASE_CELL_WIDTH))
    const maxRows = Math.max(2, Math.floor(usableHeight / CELL_HEIGHT))
    const cellWidth = (viewportSize.width - GRID_INSET * 2 - ICON_WIDTH) / (maxCols - 1)
    return { maxCols, maxRows, cellWidth }
  }, [viewportSize])

  // Resolve each desktop icon's (col, row) and pixel coordinates.
  // Saved user positions take precedence; unsaved icons default to the right-side columns.
  const iconPositions = useMemo(() => {
    const { maxCols, maxRows, cellWidth } = gridMetrics
    const occupied = new Set<string>()
    const resolved = new Map<string, GridCell>()

    for (const item of desktopItems) {
      const saved = layout[item.id]
      if (saved) {
        const cell = findNearestFreeCell(saved.col, saved.row, maxCols, maxRows, occupied)
        occupied.add(cellKey(cell.col, cell.row))
        resolved.set(item.id, cell)
      }
    }

    for (const [index, item] of desktopItems.entries()) {
      if (resolved.has(item.id)) continue
      const baseColOffset = item.desktopPosition?.col ?? 0
      const baseRow = item.desktopPosition?.row ?? index
      const wrappedColOffset = baseColOffset + Math.floor(baseRow / maxRows)
      const defaultCol = item.node ? 0 : Math.max(0, maxCols - 1 - wrappedColOffset)
      const defaultRow = baseRow % maxRows
      const cell = findNearestFreeCell(defaultCol, defaultRow, maxCols, maxRows, occupied)
      occupied.add(cellKey(cell.col, cell.row))
      resolved.set(item.id, cell)
    }

    return desktopItems.map((item) => {
      const cell = resolved.get(item.id) ?? { col: 0, row: 0 }
      const baseLeft = Math.round(GRID_INSET + cell.col * cellWidth)
      const baseTop = GRID_INSET + cell.row * CELL_HEIGHT
      const isDragged = Boolean(dragState?.active && dragState.ids.includes(item.id))

      return {
        item,
        col: cell.col,
        row: cell.row,
        left: isDragged && dragState ? baseLeft + dragState.dx : baseLeft,
        top: isDragged && dragState ? baseTop + dragState.dy : baseTop,
        isDragged,
      }
    })
  }, [gridMetrics, layout, dragState, desktopItems])

  const handleIconPointerDown = (id: string, e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return
    setContextMenu(null)

    if (desktopItems.some((item) => item.id === id && item.node)) return

    const movingIds = selectedIds.includes(id) ? selectedIds : [id]
    const origins: DragState['origins'] = {}
    for (const pos of iconPositions) {
      if (movingIds.includes(pos.item.id)) {
        origins[pos.item.id] = {
          left: Math.round(GRID_INSET + pos.col * gridMetrics.cellWidth),
          top: GRID_INSET + pos.row * CELL_HEIGHT,
          col: pos.col,
          row: pos.row,
        }
      }
    }

    setDragState({
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
      active: false,
      ids: movingIds,
      origins,
    })
  }

  useEffect(() => {
    if (!dragState) return

    const handlePointerMove = (e: globalThis.PointerEvent) => {
      const dx = e.clientX - dragState.startX
      const dy = e.clientY - dragState.startY
      const active = dragState.active || Math.hypot(dx, dy) > 5
      setDragState((prev) => (prev ? { ...prev, dx, dy, active } : null))
    }

    const handlePointerUp = (e: globalThis.PointerEvent) => {
      const dx = e.clientX - dragState.startX
      const dy = e.clientY - dragState.startY
      const didDrag = dragState.active || Math.hypot(dx, dy) > 5

      if (didDrag) {
        suppressClickRef.current = true
        window.setTimeout(() => {
          suppressClickRef.current = false
        }, 0)

        const { maxCols, maxRows, cellWidth } = gridMetrics
        const occupied = new Set<string>()
        for (const pos of iconPositions) {
          if (!dragState.ids.includes(pos.item.id)) {
            occupied.add(cellKey(pos.col, pos.row))
          }
        }

        const updates: DesktopLayoutMap = {}
        for (const id of dragState.ids) {
          const origin = dragState.origins[id]
          if (!origin) continue
          const targetCol = (origin.left + dx - GRID_INSET) / cellWidth
          const targetRow = (origin.top + dy - GRID_INSET) / CELL_HEIGHT
          const snapped = findNearestFreeCell(targetCol, targetRow, maxCols, maxRows, occupied)
          occupied.add(cellKey(snapped.col, snapped.row))
          updates[id] = snapped
        }

        if (Object.keys(updates).length > 0) {
          onUpdateLayout(updates)
        }
      }

      setDragState(null)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
    }
  }, [dragState, gridMetrics, iconPositions, onUpdateLayout])

  const handleSelectIcon = (id: string, multi: boolean) => {
    if (suppressClickRef.current) return
    setContextMenu(null)
    if (multi) {
      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((selectedId) => selectedId !== id) : [...prev, id],
      )
    } else {
      setSelectedIds([id])
    }
  }

  const handleOpenItem = (id: string) => {
    const item = desktopItems.find((candidate) => candidate.id === id)
    if (!item) return
    if (item.app) onOpenApp(item.app.id)
    else if (item.path && item.node) onOpenFile(item.path, item.node)
  }

  const getDesktopDropTarget = (event: DragEvent<HTMLDivElement>): DesktopItem | null => {
    const targetIcon = (event.target as HTMLElement).closest<HTMLElement>('[data-desktop-icon]')
    if (!targetIcon) return null
    const targetId = targetIcon.dataset.desktopIcon
    const item = desktopItems.find((candidate) => candidate.id === targetId)
    return item?.node?.type === 'dir' || item?.app?.id === 'recycle-bin' ? item : null
  }

  const handleDesktopDragStart = (event: DragEvent<HTMLDivElement>) => {
    const targetIcon = (event.target as HTMLElement).closest<HTMLElement>('[data-desktop-icon]')
    const targetId = targetIcon?.dataset.desktopIcon
    const item = desktopItems.find((candidate) => candidate.id === targetId)
    if (!item?.path || !item.node) return

    const selectedFiles = desktopItems
      .filter(
        (candidate): candidate is DesktopItem & { path: string } =>
          selectedIds.includes(candidate.id) && typeof candidate.path === 'string',
      )
      .map((candidate) => candidate.path)
    const paths = selectedIds.includes(item.id) && selectedFiles.length > 0
      ? selectedFiles
      : [item.path]
    writeVfsDragPayload(event.dataTransfer, { source: 'desktop', paths })
  }

  const handleDesktopDragOver = (event: DragEvent<HTMLDivElement>) => {
    const appShortcutDrag = hasAppShortcutDragPayload(event.dataTransfer)
    if (!appShortcutDrag && !hasVfsDragPayload(event.dataTransfer)) {
      setDropTargetId(null)
      return
    }
    if (appShortcutDrag) {
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      setDropTargetId(null)
      return
    }
    const target = getDesktopDropTarget(event)
    const targetIcon = (event.target as HTMLElement).closest<HTMLElement>('[data-desktop-icon]')
    if (targetIcon && !target) {
      setDropTargetId(null)
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDropTargetId(target?.id ?? null)
  }

  const repositionDesktopFiles = (paths: string[], event: DragEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const draggedIds = paths
      .map((path) => `file:${path}`)
      .filter((id) => desktopItems.some((item) => item.id === id))
    if (draggedIds.length === 0) return

    const { maxCols, maxRows, cellWidth } = gridMetrics
    const occupied = new Set(
      iconPositions
        .filter((position) => !draggedIds.includes(position.item.id))
        .map((position) => cellKey(position.col, position.row)),
    )
    const targetCol =
      (event.clientX - rect.left - GRID_INSET - ICON_WIDTH / 2) / cellWidth
    const targetRow =
      (event.clientY - rect.top - GRID_INSET - ICON_HEIGHT / 2) / CELL_HEIGHT
    const updates: DesktopLayoutMap = {}
    for (const [index, id] of draggedIds.entries()) {
      const cell = findNearestFreeCell(
        targetCol,
        targetRow + index,
        maxCols,
        maxRows,
        occupied,
      )
      occupied.add(cellKey(cell.col, cell.row))
      updates[id] = cell
    }
    onUpdateLayout(updates)
  }

  const addAppShortcutAt = useCallback((appId: AppId, clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const targetCol = (clientX - rect.left - GRID_INSET - ICON_WIDTH / 2) / gridMetrics.cellWidth
    const targetRow = (clientY - rect.top - GRID_INSET - ICON_HEIGHT / 2) / CELL_HEIGHT
    const occupied = new Set(iconPositions.map((position) => cellKey(position.col, position.row)))
    const position = findNearestFreeCell(
      targetCol,
      targetRow,
      gridMetrics.maxCols,
      gridMetrics.maxRows,
      occupied,
    )
    onAddAppShortcut(
      { id: `app-shortcut:${appId}:${crypto.randomUUID()}`, appId },
      position,
    )
  }, [gridMetrics, iconPositions, onAddAppShortcut])

  useEffect(() => {
    const handleDragOver = (event: globalThis.DragEvent) => {
      if (!event.dataTransfer) return
      if (!hasAppShortcutDragPayload(event.dataTransfer)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    }
    const handleDrop = (event: globalThis.DragEvent) => {
      if (!event.dataTransfer) return
      if (containerRef.current?.contains(event.target as Node)) return
      const appId = readAppShortcutDragPayload(event.dataTransfer)
      if (!appId) return
      event.preventDefault()
      addAppShortcutAt(appId, event.clientX, event.clientY)
    }
    window.addEventListener('dragover', handleDragOver)
    window.addEventListener('drop', handleDrop)
    return () => {
      window.removeEventListener('dragover', handleDragOver)
      window.removeEventListener('drop', handleDrop)
    }
  }, [addAppShortcutAt])

  const handleDesktopDrop = (event: DragEvent<HTMLDivElement>) => {
    const appId = readAppShortcutDragPayload(event.dataTransfer)
    const payload = readVfsDragPayload(event.dataTransfer)
    const target = getDesktopDropTarget(event)
    const targetIcon = (event.target as HTMLElement).closest<HTMLElement>('[data-desktop-icon]')
    setDropTargetId(null)
    if (appId) {
      event.preventDefault()
      event.stopPropagation()
      addAppShortcutAt(appId, event.clientX, event.clientY)
      return
    }
    if (!payload || (targetIcon && !target)) return
    event.preventDefault()
    event.stopPropagation()

    if (payload.source === 'desktop' && !target) {
      repositionDesktopFiles(payload.paths, event)
      return
    }

    if (target?.app?.id === 'recycle-bin') {
      const tree = loadVfs()
      let failed = 0
      for (const path of payload.paths) {
        if (!moveToTrash(tree, path)) failed++
      }
      setVfsTree({ ...tree })
      if (failed > 0) {
        setDialog({
          open: true,
          kind: 'message',
          title: 'Some items could not be moved',
          message: `${failed} item(s) could not be moved to the Recycle Bin.`,
          onConfirm: closeDialog,
        })
      }
      return
    }

    const destination = target?.path ?? `${HOME_DIR}/Desktop`
    const tree = loadVfs()
    let failed = 0
    for (const source of payload.paths) {
      if (tree[source] && (source === destination || getParentPath(source) === destination)) continue
      if (!movePath(tree, source, destination)) failed++
    }
    setVfsTree({ ...tree })
    if (failed > 0) {
      setDialog({
        open: true,
        kind: 'message',
        title: 'Some items could not be moved',
        message: `${failed} item(s) could not be moved to this location.`,
        onConfirm: closeDialog,
      })
    }
  }

  const requestCreateDesktopItem = (
    type: 'folder' | 'text-file',
    directory = `${HOME_DIR}/Desktop`,
  ) => {
    const defaultValue = type === 'folder'
      ? 'New folder'
      : getAvailableFileName(loadVfs(), directory, 'untitled.txt')
    setDialog({
      open: true,
      kind: 'input',
      title: type === 'folder' ? 'New Folder' : 'New Text File',
      defaultValue,
      confirmLabel: 'Create',
      onConfirm: (value) => {
        closeDialog()
        const name = value?.trim()
        if (!name) return
        if (name.includes('/') || name === '.' || name === '..') {
          setDialog({
            open: true,
            kind: 'message',
            title: 'Invalid name',
            message: 'Enter a name without a slash.',
            onConfirm: closeDialog,
          })
          return
        }

        const tree = loadVfs()
        const created =
          type === 'folder'
            ? createDirectory(tree, directory, name)
            : createFile(tree, directory, name, '', 'text/plain')
        if (!created) {
          setDialog({
            open: true,
            kind: 'message',
            title: 'Unable to create item',
            message: 'An item with that name may already exist, or the name is invalid.',
            onConfirm: closeDialog,
          })
          return
        }
        setVfsTree({ ...tree })
      },
    })
  }

  const renameDesktopItem = (path: string, name: string) => {
    const tree = loadVfs()
    if (!renamePath(tree, path, name)) {
      setDialog({
        open: true,
        kind: 'message',
        title: 'Unable to rename item',
        message: 'The name may be invalid or already exist.',
        onConfirm: closeDialog,
      })
      return
    }
    setVfsTree({ ...tree })
  }

  const deleteDesktopItem = (path: string) => {
    const tree = loadVfs()
    if (!moveToTrash(tree, path)) {
      setDialog({
        open: true,
        kind: 'message',
        title: 'Unable to delete item',
        message: 'The item could not be moved to the Recycle Bin.',
        onConfirm: closeDialog,
      })
      return
    }
    setVfsTree({ ...tree })
  }

  const requestDeleteDesktopItem = (path: string, name: string) => {
    if (!confirmBeforeDelete) {
      deleteDesktopItem(path)
      return
    }
    setDialog({
      open: true,
      kind: 'confirm',
      title: 'Move to Trash',
      message: `Move "${name}" to the Recycle Bin?`,
      confirmLabel: 'Move',
      onConfirm: () => {
        closeDialog()
        deleteDesktopItem(path)
      },
    })
  }

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('[role="menu"]')) return
    if ((e.target as HTMLElement).closest('[data-desktop-icon]')) return
    setContextMenu(null)
    setSelectedIds([])

    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    setMarquee({ startX: x, startY: y, currentX: x, currentY: y })
  }

  useEffect(() => {
    if (!marquee) return

    const handlePointerMove = (e: globalThis.PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return
      const currentX = Math.max(0, Math.min(rect.width, e.clientX - rect.left))
      const currentY = Math.max(0, Math.min(rect.height, e.clientY - rect.top))

      setMarquee((prev) => (prev ? { ...prev, currentX, currentY } : null))

      const left = Math.min(marquee.startX, currentX)
      const right = Math.max(marquee.startX, currentX)
      const top = Math.min(marquee.startY, currentY)
      const bottom = Math.max(marquee.startY, currentY)

      const hits = iconPositions
        .filter(({ left: ix, top: iy }) => {
          const iRight = ix + ICON_WIDTH
          const iBottom = iy + ICON_HEIGHT
          return ix < right && iRight > left && iy < bottom && iBottom > top
        })
        .map(({ item }) => item.id)

      setSelectedIds(hits)
    }

    const handlePointerUp = () => setMarquee(null)

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  }, [marquee, iconPositions])

  const openDesktopContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    if ((e.target as HTMLElement).closest('[data-desktop-icon]')) return
    setSelectedIds([])
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          id: 'open-terminal',
          label: 'Open Terminal',
          shortcut: 'Ctrl+Alt+T',
          onSelect: () => onOpenApp('terminal'),
        },
        {
          id: 'open-notepad',
          label: 'Open Notepad',
          onSelect: () => onOpenApp('notepad'),
        },
        {
          id: 'open-explorer',
          label: 'Open File Explorer',
          onSelect: () => onOpenApp('file-explorer'),
        },
        {
          id: 'new',
          label: 'New',
          separatorBefore: true,
          onSelect: () => undefined,
          children: [
            {
              id: 'new-folder',
              label: 'New Folder',
              onSelect: () => requestCreateDesktopItem('folder'),
            },
            {
              id: 'new-text-file',
              label: 'New Text File',
              onSelect: () => requestCreateDesktopItem('text-file'),
            },
          ],
        },
        ...(hiddenItems.length > 0
          ? [{
              id: 'restore-hidden',
              label: 'Restore desktop icons',
              separatorBefore: true,
              onSelect: onRestoreHiddenItems,
            }]
          : []),
        {
          id: 'reset-layout',
          label: 'Reset Icon Layout',
          separatorBefore: true,
          onSelect: onResetLayout,
        },
        {
          id: 'cycle-wallpaper',
          label: 'Next Wallpaper',
          onSelect: onCycleWallpaper,
        },
        {
          id: 'toggle-theme',
          label: 'Switch Light / Dark',
          onSelect: onToggleTheme,
        },
        {
          id: 'toggle-labels',
          label: showLabels ? 'Hide Icon Labels' : 'Show Icon Labels',
          onSelect: onToggleLabels,
        },
        {
          id: 'settings',
          label: 'Personalize NexOS',
          separatorBefore: true,
          onSelect: () => onOpenApp('settings'),
        },
        {
          id: 'about',
          label: 'About NexOS',
          onSelect: () => onOpenApp('about'),
        },
      ],
    })
  }

  const openIconContextMenu = (e: MouseEvent, id: string) => {
    const item = desktopItems.find((candidate) => candidate.id === id)
    if (!item) return
    const app = item.app
    if (!app && (!item.path || !item.node)) return
    const itemPath = item.path
    const isPinned = app ? dockPinnedIds.includes(app.id) : false
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: app
        ? [
            {
              id: 'open',
              label: `Open ${app.name}`,
              shortcut: 'Enter',
              onSelect: () => onOpenApp(app.id),
            },
            {
              id: 'pin-dock',
              label: isPinned ? 'Unpin from Dock' : 'Pin to Dock',
              onSelect: () => onTogglePinApp(app.id),
            },
            {
              id: 'remove',
              label: 'Remove from desktop',
              onSelect: () => onHideItem(id),
            },
            {
              id: 'settings',
              label: 'System Settings',
              separatorBefore: true,
              onSelect: () => onOpenApp('settings'),
            },
          ]
        : [
            {
              id: 'open',
              label: `Open ${item.name}`,
              shortcut: 'Enter',
              onSelect: () => handleOpenItem(id),
            },
            ...(item.node?.type === 'dir' && itemPath
              ? [{
                  id: 'new',
                  label: 'New',
                  separatorBefore: true,
                  onSelect: () => undefined,
                  children: [
                    {
                      id: 'new-folder',
                      label: 'New Folder',
                      onSelect: () => requestCreateDesktopItem('folder', itemPath),
                    },
                    {
                      id: 'new-text-file',
                      label: 'New Text File',
                      onSelect: () => requestCreateDesktopItem('text-file', itemPath),
                    },
                  ],
                }]
              : []),
            {
              id: 'rename',
              label: 'Rename',
              onSelect: () =>
                setDialog({
                  open: true,
                  kind: 'input',
                  title: 'Rename item',
                  defaultValue: item.name,
                  confirmLabel: 'Rename',
                  onConfirm: (name) => {
                    closeDialog()
                    if (name?.trim() && item.path) renameDesktopItem(item.path, name.trim())
                  },
                }),
            },
            {
              id: 'delete',
              label: 'Delete',
              onSelect: () => {
                if (item.path) requestDeleteDesktopItem(item.path, item.name)
              },
            },
            {
              id: 'remove',
              label: 'Remove from desktop',
              onSelect: () => onHideItem(id),
            },
          ],
    })
  }

  const marqueeRect = marquee
    ? {
        left: Math.min(marquee.startX, marquee.currentX),
        top: Math.min(marquee.startY, marquee.currentY),
        width: Math.abs(marquee.currentX - marquee.startX),
        height: Math.abs(marquee.currentY - marquee.startY),
      }
    : null

  return (
    <div
      ref={containerRef}
      role="list"
      aria-label="Desktop icons"
      onPointerDown={handlePointerDown}
      onContextMenu={openDesktopContextMenu}
      onDragStart={handleDesktopDragStart}
      onDragEnd={() => setDropTargetId(null)}
      onDragOver={handleDesktopDragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDropTargetId(null)
        }
      }}
      onDrop={handleDesktopDrop}
      className="relative z-[1] flex-1 overflow-hidden"
    >
      {showIcons && iconPositions.map(({ item, left, top, isDragged }) => (
        <DesktopIcon
          key={item.id}
          id={item.id}
          name={item.name}
          icon={item.icon}
          left={left}
          top={top}
          selected={selectedIds.includes(item.id)}
          dragging={isDragged}
          dropTarget={dropTargetId === item.id}
          draggable={Boolean(item.node)}
          showLabel={showLabels}
          onPointerDown={handleIconPointerDown}
          onSelect={handleSelectIcon}
          onOpen={handleOpenItem}
          onContextMenu={openIconContextMenu}
        />
      ))}

      {marqueeRect && (marqueeRect.width > 3 || marqueeRect.height > 3) && (
        <div
          className="pointer-events-none absolute z-[3] rounded-md border border-[var(--nx-accent)] bg-[color-mix(in_srgb,var(--nx-accent)_16%,transparent)]"
          style={{
            left: `${marqueeRect.left}px`,
            top: `${marqueeRect.top}px`,
            width: `${marqueeRect.width}px`,
            height: `${marqueeRect.height}px`,
          }}
        />
      )}

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}
      {dialog.open && (
        <DialogBox
          open={dialog.open}
          kind={dialog.kind}
          title={dialog.title}
          message={dialog.message}
          defaultValue={dialog.defaultValue}
          confirmLabel={dialog.confirmLabel}
          onConfirm={dialog.onConfirm}
          onCancel={closeDialog}
        />
      )}
    </div>
  )
}

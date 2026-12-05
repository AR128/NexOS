import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { DESKTOP_APPS } from '../../data/apps'
import type { DesktopLayoutMap, GridCell } from '../../hooks/useDesktopLayout'
import type { AppDefinition, AppId, ContextMenuItem } from '../../types/os'
import { ContextMenu } from '../common/ContextMenu'
import { DesktopIcon } from './DesktopIcon'

interface DesktopGridProps {
  showLabels: boolean
  showIcons: boolean
  layout: DesktopLayoutMap
  dockPinnedIds: AppId[]
  onUpdateLayout: (updates: DesktopLayoutMap) => void
  onResetLayout: () => void
  onTogglePinApp: (appId: AppId) => void
  onOpenApp: (appId: AppId) => void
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
  ids: AppId[]
  origins: Partial<Record<AppId, { left: number; top: number; col: number; row: number }>>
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
  dockPinnedIds,
  onUpdateLayout,
  onResetLayout,
  onTogglePinApp,
  onOpenApp,
  onToggleLabels,
  onToggleTheme,
  onCycleWallpaper,
}: DesktopGridProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const suppressClickRef = useRef(false)

  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }))
  const [selectedIds, setSelectedIds] = useState<AppId[]>([])
  const [marquee, setMarquee] = useState<MarqueeBox | null>(null)
  const [dragState, setDragState] = useState<DragState | null>(null)
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    items: ContextMenuItem[]
  } | null>(null)

  useEffect(() => {
    const handleResize = () =>
      setViewportSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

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
    const resolved = new Map<AppId, GridCell>()

    for (const app of DESKTOP_APPS) {
      const saved = layout[app.id]
      if (saved) {
        const cell = findNearestFreeCell(saved.col, saved.row, maxCols, maxRows, occupied)
        occupied.add(cellKey(cell.col, cell.row))
        resolved.set(app.id, cell)
      }
    }

    for (const app of DESKTOP_APPS) {
      if (resolved.has(app.id)) continue
      const baseColOffset = app.desktopPosition?.col ?? 0
      const baseRow = app.desktopPosition?.row ?? 0
      const wrappedColOffset = baseColOffset + Math.floor(baseRow / maxRows)
      const defaultCol = Math.max(0, maxCols - 1 - wrappedColOffset)
      const defaultRow = baseRow % maxRows
      const cell = findNearestFreeCell(defaultCol, defaultRow, maxCols, maxRows, occupied)
      occupied.add(cellKey(cell.col, cell.row))
      resolved.set(app.id, cell)
    }

    return DESKTOP_APPS.map((app) => {
      const cell = resolved.get(app.id) ?? { col: 0, row: 0 }
      const baseLeft = Math.round(GRID_INSET + cell.col * cellWidth)
      const baseTop = GRID_INSET + cell.row * CELL_HEIGHT
      const isDragged = Boolean(dragState?.active && dragState.ids.includes(app.id))

      return {
        app,
        col: cell.col,
        row: cell.row,
        left: isDragged && dragState ? baseLeft + dragState.dx : baseLeft,
        top: isDragged && dragState ? baseTop + dragState.dy : baseTop,
        isDragged,
      }
    })
  }, [gridMetrics, layout, dragState])

  const handleIconPointerDown = (appId: AppId, e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return
    setContextMenu(null)

    const movingIds = selectedIds.includes(appId) ? selectedIds : [appId]
    const origins: DragState['origins'] = {}
    for (const pos of iconPositions) {
      if (movingIds.includes(pos.app.id)) {
        origins[pos.app.id] = {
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
          if (!dragState.ids.includes(pos.app.id)) {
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

  const handleSelectIcon = (appId: AppId, multi: boolean) => {
    if (suppressClickRef.current) return
    setContextMenu(null)
    if (multi) {
      setSelectedIds((prev) =>
        prev.includes(appId) ? prev.filter((id) => id !== appId) : [...prev, appId],
      )
    } else {
      setSelectedIds([appId])
    }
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
        .map(({ app }) => app.id)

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

  const openIconContextMenu = (e: MouseEvent, app: AppDefinition) => {
    const isPinned = dockPinnedIds.includes(app.id)
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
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
          id: 'settings',
          label: 'System Settings',
          separatorBefore: true,
          onSelect: () => onOpenApp('settings'),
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
      className="relative z-[1] flex-1 overflow-hidden"
    >
      {showIcons && iconPositions.map(({ app, left, top, isDragged }) => (
        <DesktopIcon
          key={app.id}
          app={app}
          left={left}
          top={top}
          selected={selectedIds.includes(app.id)}
          dragging={isDragged}
          showLabel={showLabels}
          onPointerDown={handleIconPointerDown}
          onSelect={handleSelectIcon}
          onOpen={onOpenApp}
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
    </div>
  )
}

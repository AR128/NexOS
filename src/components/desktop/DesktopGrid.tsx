import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { DESKTOP_APPS } from '../../data/apps'
import type { AppDefinition, AppId, ContextMenuItem, DesktopLayoutSettings } from '../../types/os'
import { ContextMenu } from '../common/ContextMenu'
import { DesktopIcon } from './DesktopIcon'

interface DesktopGridProps {
  showLabels: boolean
  showIcons: boolean
  desktopLayout?: DesktopLayoutSettings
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

const CELL_WIDTH = 96
const CELL_HEIGHT = 98
const GRID_INSET = 22

export function DesktopGrid({
  showLabels,
  showIcons,
  desktopLayout,
  onOpenApp,
  onToggleLabels,
  onToggleTheme,
  onCycleWallpaper,
}: DesktopGridProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }))
  const [selectedIds, setSelectedIds] = useState<AppId[]>([])
  const [marquee, setMarquee] = useState<MarqueeBox | null>(null)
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

  // Arrange clean icons along the right side of the desktop (casual macOS-style layout)
  const iconPositions = useMemo(() => {
    const availableHeight = Math.max(240, viewportSize.height - 110 - GRID_INSET * 2)
    const maxRows = Math.max(1, Math.floor(availableHeight / CELL_HEIGHT))

    const colRowOffsets = new Map<number, number>()
    return DESKTOP_APPS.map((app) => {
      const override = desktopLayout?.iconPositions?.[app.id]
      const baseCol = override?.col ?? app.desktopPosition?.col ?? 0
      const baseRow = override?.row ?? app.desktopPosition?.row ?? 0

      let col = baseCol
      let row = baseRow
      if (row >= maxRows) {
        col += Math.floor(row / maxRows)
        row = row % maxRows
      }

      const taken = colRowOffsets.get(col) ?? 0
      const finalRow = Math.max(row, taken)
      const wrappedCol = col + Math.floor(finalRow / maxRows)
      const wrappedRow = finalRow % maxRows
      colRowOffsets.set(wrappedCol, wrappedRow + 1)

      const right = GRID_INSET + wrappedCol * CELL_WIDTH
      const top = GRID_INSET + wrappedRow * CELL_HEIGHT
      const left = viewportSize.width - right - 84

      return { app, right, top, left }
    })
  }, [viewportSize, desktopLayout])

  const handleSelectIcon = (appId: AppId, multi: boolean) => {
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
          const iRight = ix + 84
          const iBottom = iy + 88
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
          id: 'cycle-wallpaper',
          label: 'Next Wallpaper',
          separatorBefore: true,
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
      {showIcons && iconPositions.map(({ app, right, top }) => (
        <DesktopIcon
          key={app.id}
          app={app}
          right={right}
          top={top}
          selected={selectedIds.includes(app.id)}
          showLabel={showLabels}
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

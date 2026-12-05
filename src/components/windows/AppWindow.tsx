import { useRef, type PointerEvent, type ReactNode } from 'react'
import type { WindowInstance } from '../../types/os'
import { OsIcon } from '../icons/OsIcons'

interface AppWindowProps {
  win: WindowInstance
  isActive: boolean
  onFocus: () => void
  onMinimize: () => void
  onToggleMaximize: () => void
  onClose: () => void
  onMove: (x: number, y: number) => void
  onResize: (x: number, y: number, width: number, height: number) => void
  children: ReactNode
}

type ResizeDirection = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'

interface ResizeState {
  direction: ResizeDirection
  startX: number
  startY: number
  originX: number
  originY: number
  originWidth: number
  originHeight: number
  boundsWidth: number
  boundsHeight: number
}

const RESIZE_HANDLES: Array<{ direction: ResizeDirection; className: string; label: string }> = [
  { direction: 'n', className: 'top-0 left-3 right-3 h-1.5 cursor-ns-resize', label: 'top edge' },
  { direction: 'ne', className: 'top-0 right-0 h-3 w-3 cursor-nesw-resize', label: 'top right corner' },
  { direction: 'e', className: 'top-3 right-0 bottom-3 w-1.5 cursor-ew-resize', label: 'right edge' },
  { direction: 'se', className: 'right-0 bottom-0 h-3 w-3 cursor-nwse-resize', label: 'bottom right corner' },
  { direction: 's', className: 'right-3 bottom-0 left-3 h-1.5 cursor-ns-resize', label: 'bottom edge' },
  { direction: 'sw', className: 'bottom-0 left-0 h-3 w-3 cursor-nesw-resize', label: 'bottom left corner' },
  { direction: 'w', className: 'top-3 bottom-3 left-0 w-1.5 cursor-ew-resize', label: 'left edge' },
  { direction: 'nw', className: 'top-0 left-0 h-3 w-3 cursor-nwse-resize', label: 'top left corner' },
]

export function AppWindow({
  win,
  isActive,
  onFocus,
  onMinimize,
  onToggleMaximize,
  onClose,
  onMove,
  onResize,
  children,
}: AppWindowProps) {
  const dragStateRef = useRef<{
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)
  const resizeStateRef = useRef<ResizeState | null>(null)

  if (win.minimized) return null

  const handleTitlebarPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    onFocus()
    if (win.maximized || e.button !== 0) return

    e.currentTarget.setPointerCapture(e.pointerId)
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: win.x,
      originY: win.y,
    }
  }

  const handleTitlebarPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current
    if (!drag) return
    const nextX = Math.max(-win.width + 120, Math.min(window.innerWidth - 120, drag.originX + (e.clientX - drag.startX)))
    const nextY = Math.max(0, Math.min(window.innerHeight - 92, drag.originY + (e.clientY - drag.startY)))
    onMove(nextX, nextY)
  }

  const handleTitlebarPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current) {
      dragStateRef.current = null
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    }
  }

  const handleResizePointerDown = (
    e: PointerEvent<HTMLButtonElement>,
    direction: ResizeDirection,
  ) => {
    e.preventDefault()
    e.stopPropagation()
    onFocus()
    if (win.maximized || e.button !== 0) return

    const bounds = e.currentTarget.parentElement?.parentElement?.getBoundingClientRect()
    if (!bounds) return
    resizeStateRef.current = {
      direction,
      startX: e.clientX,
      startY: e.clientY,
      originX: win.x,
      originY: win.y,
      originWidth: win.width,
      originHeight: win.height,
      boundsWidth: bounds.width,
      boundsHeight: bounds.height,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handleResizePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const resize = resizeStateRef.current
    if (!resize) return

    const dx = e.clientX - resize.startX
    const dy = e.clientY - resize.startY
    const minWidth = Math.min(320, resize.boundsWidth)
    const minHeight = Math.min(200, resize.boundsHeight)
    let x = resize.originX
    let y = resize.originY
    let width = resize.originWidth
    let height = resize.originHeight

    if (resize.direction.includes('e')) {
      const maxWidth = Math.max(minWidth, resize.boundsWidth - resize.originX)
      width = Math.min(maxWidth, Math.max(minWidth, resize.originWidth + dx))
    }
    if (resize.direction.includes('s')) {
      const maxHeight = Math.max(minHeight, resize.boundsHeight - resize.originY)
      height = Math.min(maxHeight, Math.max(minHeight, resize.originHeight + dy))
    }
    if (resize.direction.includes('w')) {
      const right = resize.originX + resize.originWidth
      x = Math.max(0, Math.min(right - minWidth, resize.originX + dx))
      width = right - x
    }
    if (resize.direction.includes('n')) {
      const bottom = resize.originY + resize.originHeight
      y = Math.max(0, Math.min(bottom - minHeight, resize.originY + dy))
      height = bottom - y
    }

    onResize(x, y, width, height)
  }

  const handleResizePointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    resizeStateRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  const frameStyle = win.maximized
    ? { left: 0, top: 0, width: '100%', height: '100%', zIndex: win.zIndex }
    : {
        left: `${win.x}px`,
        top: `${win.y}px`,
        width: `${win.width}px`,
        height: `${win.height}px`,
        zIndex: win.zIndex,
      }

  return (
    <section
      role="dialog"
      aria-label={win.title}
      style={frameStyle}
      onPointerDown={onFocus}
      className={`nx-glass-window pointer-events-auto absolute flex flex-col overflow-hidden transition-[box-shadow,border-color] duration-150 ${
        win.maximized ? 'rounded-none' : 'rounded-2xl'
      } ${
        isActive
          ? 'border-[var(--nx-surface-border-strong)]'
          : 'opacity-92'
      }`}
    >
      <header
        onPointerDown={handleTitlebarPointerDown}
        onPointerMove={handleTitlebarPointerMove}
        onPointerUp={handleTitlebarPointerUp}
        onDoubleClick={onToggleMaximize}
        className={`flex h-10 shrink-0 items-center justify-between border-b border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3.5 select-none ${
          isActive ? '' : 'opacity-75'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <OsIcon name={win.icon} className="h-4 w-4 shrink-0 text-[var(--nx-text-secondary)]" />
          <h2 className="truncate text-[13px] font-medium text-[var(--nx-text-primary)]">
            {win.title}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={`Minimize ${win.title}`}
            onClick={onMinimize}
            className="flex h-6 w-6 items-center justify-center rounded-md text-xs text-[var(--nx-text-secondary)] transition-colors hover:bg-[var(--nx-surface-glass-strong)] hover:text-[var(--nx-text-primary)]"
          >
            &#x2212;
          </button>
          <button
            type="button"
            aria-label={win.maximized ? `Restore ${win.title}` : `Maximize ${win.title}`}
            onClick={onToggleMaximize}
            className="flex h-6 w-6 items-center justify-center rounded-md text-xs text-[var(--nx-text-secondary)] transition-colors hover:bg-[var(--nx-surface-glass-strong)] hover:text-[var(--nx-text-primary)]"
          >
            {win.maximized ? '\u29c9' : '\u25a1'}
          </button>
          <button
            type="button"
            aria-label={`Close ${win.title}`}
            onClick={onClose}
            className="flex h-6 w-6 items-center justify-center rounded-md text-sm text-[var(--nx-text-secondary)] transition-colors hover:bg-rose-500/80 hover:text-white"
          >
            &times;
          </button>
        </div>
      </header>

      <div className="nx-scroll min-h-0 flex-1 overflow-auto bg-[color-mix(in_srgb,var(--nx-bg-base)_25%,transparent)]">
        {children}
      </div>
      {!win.maximized && RESIZE_HANDLES.map(({ direction, className, label }) => (
        <button
          key={direction}
          type="button"
          aria-label={`Resize ${win.title} from ${label}`}
          className={`absolute z-20 touch-none bg-transparent p-0 outline-none hover:bg-white/10 active:bg-white/20 ${className}`}
          onPointerDown={(event) => handleResizePointerDown(event, direction)}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          onPointerCancel={handleResizePointerUp}
        />
      ))}
    </section>
  )
}

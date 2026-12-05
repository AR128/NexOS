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
  children: ReactNode
}

export function AppWindow({
  win,
  isActive,
  onFocus,
  onMinimize,
  onToggleMaximize,
  onClose,
  onMove,
  children,
}: AppWindowProps) {
  const dragStateRef = useRef<{
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)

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
    </section>
  )
}

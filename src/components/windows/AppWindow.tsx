import { useLayoutEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import type { WindowInstance } from '../../types/os'
import { OsIcon } from '../icons/OsIcons'
import { WindowDragContext, type WindowDragHandlers } from './WindowDragContext'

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

function getDockTargetDelta(winEl: HTMLElement, win: WindowInstance): { dx: number; dy: number } {
  const winRect = winEl.getBoundingClientRect()
  const winCenterX = winRect.left + winRect.width / 2
  const winCenterY = winRect.top + winRect.height / 2

  const dockTarget =
    document.querySelector(`[data-dock-window="${win.id}"]`) ??
    document.querySelector(`[data-dock-app="${win.appId}"]`)

  if (dockTarget) {
    const targetRect = dockTarget.getBoundingClientRect()
    if (targetRect.width > 0 && targetRect.height > 0) {
      return {
        dx: targetRect.left + targetRect.width / 2 - winCenterX,
        dy: Math.min(targetRect.top + targetRect.height / 2, window.innerHeight - 28) - winCenterY,
      }
    }
  }

  return {
    dx: window.innerWidth / 2 - winCenterX,
    dy: window.innerHeight - 28 - winCenterY,
  }
}

function getOpenOriginDelta(winEl: HTMLElement, win: WindowInstance): { dx: number; dy: number } {
  const winRect = winEl.getBoundingClientRect()
  const winCenterX = winRect.left + winRect.width / 2
  const winCenterY = winRect.top + winRect.height / 2

  const fileSelector =
    win.filePath && typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? `[data-explorer-item="${CSS.escape(win.filePath)}"]`
      : null

  const originTarget =
    (fileSelector ? document.querySelector(fileSelector) : null) ??
    document.querySelector(`[data-desktop-icon="${win.appId}"]`) ??
    document.querySelector(`[data-dock-window="${win.id}"]`) ??
    document.querySelector(`[data-dock-app="${win.appId}"]`)

  if (originTarget) {
    const rect = originTarget.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      return {
        dx: rect.left + rect.width / 2 - winCenterX,
        dy: Math.min(rect.top + rect.height / 2, window.innerHeight - 28) - winCenterY,
      }
    }
  }

  return { dx: 0, dy: 24 }
}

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
  const windowRef = useRef<HTMLElement>(null)
  const prevMinimizedRef = useRef<boolean | null>(null)
  const activeAnimRef = useRef<Animation | null>(null)

  const dragStateRef = useRef<{
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)
  const resizeStateRef = useRef<ResizeState | null>(null)

  useLayoutEffect(() => {
    const el = windowRef.current
    if (!el) return

    const wasMinimized = prevMinimizedRef.current
    prevMinimizedRef.current = win.minimized

    if (wasMinimized === null) {
      if (win.minimized) {
        el.style.display = 'none'
        el.style.visibility = 'hidden'
        el.style.pointerEvents = 'none'
        return
      }
      el.style.display = 'flex'
      el.style.visibility = 'visible'
      el.style.pointerEvents = 'auto'
      if (typeof el.animate === 'function') {
        const { dx, dy } = getOpenOriginDelta(el, win)
        const openAnim = el.animate(
          [
            {
              transform: `translate3d(${dx}px, ${dy}px, 0) perspective(900px) rotateX(12deg) scale(0.16, 0.14)`,
              opacity: 0,
              filter: 'blur(2px)',
            },
            {
              transform: `translate3d(${dx * 0.08}px, ${dy * 0.08}px, 0) perspective(900px) rotateX(2deg) scale(1.015, 1.015)`,
              opacity: 1,
              filter: 'blur(0px)',
              offset: 0.72,
            },
            {
              transform: 'translate3d(0, 0, 0) perspective(900px) rotateX(0deg) scale(1, 1)',
              opacity: 1,
              filter: 'blur(0px)',
            },
          ],
          { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        )
        activeAnimRef.current = openAnim
        openAnim.onfinish = () => {
          if (activeAnimRef.current === openAnim) {
            activeAnimRef.current = null
          }
        }
      }
      return
    }

    if (wasMinimized === win.minimized) return

    activeAnimRef.current?.cancel()
    activeAnimRef.current = null

    if (win.minimized) {
      el.style.display = 'flex'
      el.style.visibility = 'visible'
      el.style.pointerEvents = 'none'

      if (typeof el.animate !== 'function') {
        el.style.display = 'none'
        el.style.visibility = 'hidden'
        return
      }

      const { dx, dy } = getDockTargetDelta(el, win)
      const anim = el.animate(
        [
          {
            transform: 'translate3d(0, 0, 0) perspective(900px) rotateX(0deg) scale(1, 1)',
            opacity: 1,
            filter: 'blur(0px)',
          },
          {
            transform: `translate3d(${dx * 0.28}px, ${dy * 0.22}px, 0) perspective(900px) rotateX(14deg) scale(0.7, 0.84)`,
            opacity: 0.92,
            filter: 'blur(0px)',
            offset: 0.38,
          },
          {
            transform: `translate3d(${dx}px, ${dy}px, 0) perspective(900px) rotateX(26deg) scale(0.06, 0.04)`,
            opacity: 0,
            filter: 'blur(2px)',
          },
        ],
        {
          delay: 110,
          duration: 550,
          easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
          fill: 'both',
        },
      )
      activeAnimRef.current = anim
      anim.onfinish = () => {
        if (activeAnimRef.current !== anim) return
        el.style.display = 'none'
        el.style.visibility = 'hidden'
        anim.cancel()
        activeAnimRef.current = null
      }
    } else {
      el.style.display = 'flex'
      el.style.visibility = 'visible'
      el.style.pointerEvents = 'auto'

      if (typeof el.animate !== 'function') return

      const { dx, dy } = getDockTargetDelta(el, win)
      const anim = el.animate(
        [
          {
            transform: `translate3d(${dx}px, ${dy}px, 0) perspective(900px) rotateX(22deg) scale(0.08, 0.05)`,
            opacity: 0,
          },
          {
            transform: `translate3d(${dx * 0.1}px, ${dy * 0.08}px, 0) perspective(900px) rotateX(4deg) scale(1.01, 1.01)`,
            opacity: 1,
            offset: 0.72,
          },
          {
            transform: 'translate3d(0, 0, 0) perspective(900px) rotateX(0deg) scale(1, 1)',
            opacity: 1,
          },
        ],
        {
          duration: 340,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        },
      )
      activeAnimRef.current = anim
      anim.onfinish = () => {
        if (activeAnimRef.current === anim) {
          activeAnimRef.current = null
        }
      }
    }
  }, [win])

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

  const handleTitlebarDoubleClick = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    onToggleMaximize()
  }

  const dragHandlers: WindowDragHandlers = {
    onPointerDown: handleTitlebarPointerDown,
    onPointerMove: handleTitlebarPointerMove,
    onPointerUp: handleTitlebarPointerUp,
    onDoubleClick: handleTitlebarDoubleClick,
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
      ref={windowRef}
      role="dialog"
      aria-label={win.title}
      aria-hidden={win.minimized}
      style={frameStyle}
      onPointerDown={onFocus}
      className={`nx-glass-window pointer-events-auto absolute flex flex-col overflow-hidden transition-[box-shadow,border-color,opacity] duration-150 ${
        win.maximized ? 'rounded-none' : 'rounded-2xl'
      } ${
        isActive
          ? 'border-[var(--nx-surface-border-strong)] ring-1 ring-white/10'
          : 'opacity-90'
      }`}
    >
      {win.appId !== 'terminal' && (
        <header
          onPointerDown={handleTitlebarPointerDown}
          onPointerMove={handleTitlebarPointerMove}
          onPointerUp={handleTitlebarPointerUp}
          onDoubleClick={handleTitlebarDoubleClick}
          className={`flex h-10 shrink-0 items-center justify-between border-b border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3.5 select-none ${
            isActive ? '' : 'opacity-75'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--nx-surface-glass-strong)]">
              <OsIcon name={win.icon} className="h-3.5 w-3.5 text-[var(--nx-accent-strong)]" />
            </span>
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
      )}

      <div className="nx-scroll min-h-0 flex-1 overflow-auto bg-[color-mix(in_srgb,var(--nx-bg-base)_25%,transparent)]">
        <WindowDragContext.Provider value={dragHandlers}>{children}</WindowDragContext.Provider>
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

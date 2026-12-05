import type { MouseEvent, PointerEvent } from 'react'
import type { AppDefinition } from '../../types/os'
import { OsIcon } from '../icons/OsIcons'

interface DesktopIconProps {
  app: AppDefinition
  left: number
  top: number
  selected: boolean
  dragging: boolean
  showLabel: boolean
  onPointerDown: (appId: AppDefinition['id'], e: PointerEvent<HTMLButtonElement>) => void
  onSelect: (appId: AppDefinition['id'], multi: boolean) => void
  onOpen: (appId: AppDefinition['id']) => void
  onContextMenu: (e: MouseEvent, app: AppDefinition) => void
}

export function DesktopIcon({
  app,
  left,
  top,
  selected,
  dragging,
  showLabel,
  onPointerDown,
  onSelect,
  onOpen,
  onContextMenu,
}: DesktopIconProps) {
  return (
    <button
      type="button"
      data-desktop-icon={app.id}
      aria-label={app.name}
      style={{ left: `${left}px`, top: `${top}px` }}
      onPointerDown={(e) => onPointerDown(app.id, e)}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(app.id, e.ctrlKey || e.metaKey)
      }}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onOpen(app.id)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onSelect(app.id, false)
        onContextMenu(e, app)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          onOpen(app.id)
        }
      }}
      className={`group absolute flex w-[84px] touch-none flex-col items-center gap-1.5 rounded-xl px-1.5 py-2 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-accent)] ${
        dragging
          ? 'z-10 scale-[1.03] opacity-85 transition-none'
          : 'transition-[left,top,background-color] duration-150'
      } ${
        selected
          ? 'bg-white/15 backdrop-blur-sm'
          : 'hover:bg-white/[0.07]'
      }`}
    >
      <div className="flex h-11 w-11 items-center justify-center text-[var(--nx-text-primary)] drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:scale-105">
        <OsIcon name={app.icon} className="h-8 w-8" />
      </div>

      {showLabel && (
        <span
          className="line-clamp-2 max-w-full text-[11px] font-medium leading-[1.3] text-[var(--nx-text-primary)]"
          style={{ textShadow: 'var(--nx-icon-shadow)' }}
        >
          {app.name}
        </span>
      )}
    </button>
  )
}

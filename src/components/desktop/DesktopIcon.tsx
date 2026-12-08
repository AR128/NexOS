import type { MouseEvent, PointerEvent } from 'react'
import type { IconName } from '../../types/os'
import { OsIcon } from '../icons/OsIcons'

interface DesktopIconProps {
  id: string
  name: string
  icon: IconName
  left: number
  top: number
  selected: boolean
  dragging: boolean
  dropTarget: boolean
  draggable: boolean
  showLabel: boolean
  onPointerDown: (id: string, e: PointerEvent<HTMLButtonElement>) => void
  onSelect: (id: string, multi: boolean) => void
  onOpen: (id: string) => void
  onContextMenu: (e: MouseEvent, id: string) => void
}

export function DesktopIcon({
  id,
  name,
  icon,
  left,
  top,
  selected,
  dragging,
  dropTarget,
  draggable,
  showLabel,
  onPointerDown,
  onSelect,
  onOpen,
  onContextMenu,
}: DesktopIconProps) {
  return (
    <button
      type="button"
      data-desktop-icon={id}
      aria-label={name}
      draggable={draggable}
      style={{ left: `${left}px`, top: `${top}px` }}
      onPointerDown={(e) => onPointerDown(id, e)}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(id, e.ctrlKey || e.metaKey)
      }}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onOpen(id)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onSelect(id, false)
        onContextMenu(e, id)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          onOpen(id)
        }
      }}
      className={`group absolute flex w-[84px] touch-none flex-col items-center gap-1.5 rounded-xl px-1.5 py-2 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-accent)] ${
        dragging
          ? 'z-10 scale-[1.03] opacity-85 transition-none'
          : 'transition-[left,top,background-color] duration-150'
      } ${
        selected
          ? 'bg-[color-mix(in_srgb,var(--nx-accent)_20%,transparent)] ring-1 ring-[color-mix(in_srgb,var(--nx-accent)_55%,transparent)] backdrop-blur-sm'
          : dropTarget
            ? 'bg-[color-mix(in_srgb,var(--nx-accent)_24%,transparent)] ring-1 ring-[var(--nx-accent)]'
            : 'hover:bg-[var(--nx-surface-glass)]'
      }`}
    >
      <div className="flex h-11 w-11 items-center justify-center text-[var(--nx-text-primary)] drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:scale-105">
        <OsIcon name={icon} className="h-8 w-8" />
      </div>

      {showLabel && (
        <span
          className="line-clamp-2 max-w-full text-[11px] font-medium leading-[1.3] text-[var(--nx-text-primary)]"
          style={{ textShadow: 'var(--nx-icon-shadow)' }}
        >
          {name}
        </span>
      )}
    </button>
  )
}

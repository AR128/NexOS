import { useEffect, useRef } from 'react'
import type { ContextMenuItem } from '../../types/os'

interface ContextMenuProps {
  x: number
  y: number
  items: ContextMenuItem[]
  onClose: () => void
}

export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  const clampedX = Math.min(x, window.innerWidth - 230)
  const clampedY = Math.min(y, window.innerHeight - (items.length * 36 + 70))

  return (
    <div
      ref={menuRef}
      role="menu"
      style={{ left: `${Math.max(8, clampedX)}px`, top: `${Math.max(8, clampedY)}px` }}
      className="nx-glass-panel fixed z-[100] w-56 rounded-xl p-1.5 text-[var(--nx-text-primary)] animate-in fade-in duration-100"
    >
      {items.map((item) => (
        <div key={item.id}>
          {item.separatorBefore && (
            <div className="my-1 mx-2 h-px bg-[var(--nx-surface-border)]" />
          )}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              if (!item.disabled) {
                item.onSelect()
                onClose()
              }
            }}
            className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-[13px] transition-colors hover:bg-[color-mix(in_srgb,var(--nx-accent)_16%,transparent)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span className="truncate">{item.label}</span>
            {item.shortcut && (
              <span className="ml-4 text-[11px] text-[var(--nx-text-tertiary)]">
                {item.shortcut}
              </span>
            )}
          </button>
        </div>
      ))}
    </div>
  )
}

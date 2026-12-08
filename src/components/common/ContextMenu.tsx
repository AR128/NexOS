import { useEffect, useRef, useState } from 'react'
import type { ContextMenuItem } from '../../types/os'

interface ContextMenuProps {
  x: number
  y: number
  items: ContextMenuItem[]
  onClose: () => void
}

export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [openSubmenu, setOpenSubmenu] = useState<string | null>(null)
  const opensSubmenuLeft = x + 230 + 224 > window.innerWidth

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
      className="nx-glass-panel nx-flyout-in fixed z-[100] w-56 rounded-xl border-[var(--nx-surface-border-strong)] p-1.5 text-[var(--nx-text-primary)]"
    >
      {items.map((item) => (
        <div
          key={item.id}
          className="relative"
          onPointerEnter={() => setOpenSubmenu(item.children ? item.id : null)}
          onPointerLeave={() => {
            if (item.children) setOpenSubmenu(null)
          }}
        >
          {item.separatorBefore && (
            <div className="my-1 mx-2 h-px bg-[var(--nx-surface-border)]" />
          )}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            aria-haspopup={item.children ? 'menu' : undefined}
            aria-expanded={item.children ? openSubmenu === item.id : undefined}
            onFocus={() => {
              if (item.children) setOpenSubmenu(item.id)
            }}
            onClick={() => {
              if (!item.disabled) {
                if (item.children?.length) {
                  setOpenSubmenu(item.id)
                } else {
                  item.onSelect()
                  onClose()
                }
              }
            }}
            className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-[13px] transition-colors hover:bg-[color-mix(in_srgb,var(--nx-accent)_16%,transparent)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span className="truncate">{item.label}</span>
            {item.children?.length ? (
              <span className="ml-4 text-[11px] text-[var(--nx-text-tertiary)]" aria-hidden="true">
                ›
              </span>
            ) : item.shortcut ? (
              <span className="ml-4 text-[11px] text-[var(--nx-text-tertiary)]">
                {item.shortcut}
              </span>
            ) : null}
          </button>
          {item.children?.length && openSubmenu === item.id && (
            <div
              role="menu"
              className="nx-glass-panel nx-flyout-in absolute top-0 z-[101] w-56 rounded-xl border-[var(--nx-surface-border-strong)] p-1.5 text-[var(--nx-text-primary)]"
              style={{
                left: opensSubmenuLeft ? 'auto' : 'calc(100% - 4px)',
                right: opensSubmenuLeft ? 'calc(100% - 4px)' : 'auto',
              }}
            >
              {item.children.map((child) => (
                <button
                  key={child.id}
                  type="button"
                  role="menuitem"
                  disabled={child.disabled}
                  onClick={() => {
                    if (child.disabled) return
                    child.onSelect()
                    onClose()
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-[13px] transition-colors hover:bg-[color-mix(in_srgb,var(--nx-accent)_16%,transparent)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span className="truncate">{child.label}</span>
                  {child.shortcut && (
                    <span className="ml-4 text-[11px] text-[var(--nx-text-tertiary)]">
                      {child.shortcut}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

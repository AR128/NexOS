import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { APP_REGISTRY } from '../../data/apps'
import type { AppDefinition, AppId, ContextMenuItem } from '../../types/os'
import { ContextMenu } from '../common/ContextMenu'
import { OsIcon } from '../icons/OsIcons'

interface StartMenuProps {
  open: boolean
  recentAppIds: AppId[]
  dockPinnedIds: AppId[]
  onTogglePinApp: (appId: AppId) => void
  onClose: () => void
  onOpenApp: (appId: AppId) => void
  onPowerAction: (action: 'restart' | 'shutdown') => void
}

export function StartMenu(props: StartMenuProps) {
  if (!props.open) return null
  return <StartMenuPanel {...props} />
}

function StartMenuPanel({
  recentAppIds,
  dockPinnedIds,
  onTogglePinApp,
  onClose,
  onOpenApp,
  onPowerAction,
}: StartMenuProps) {
  const [query, setQuery] = useState('')
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    items: ContextMenuItem[]
  } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 40)

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('[data-start-button]') || target.closest('[role="menu"]')) return
      if (menuRef.current && !menuRef.current.contains(target)) {
        onClose()
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (contextMenu) setContextMenu(null)
        else onClose()
      }
    }

    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose, contextMenu])

  const pinnedApps = useMemo(() => APP_REGISTRY.filter((app) => app.pinned), [])

  const recentApps = useMemo(
    () =>
      recentAppIds
        .map((id) => APP_REGISTRY.find((app) => app.id === id))
        .filter((app): app is NonNullable<typeof app> => Boolean(app))
        .slice(0, 4),
    [recentAppIds],
  )

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return APP_REGISTRY.filter(
      (app) =>
        app.name.toLowerCase().includes(q) ||
        app.description.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q),
    )
  }, [query])

  const launch = (appId: AppId) => {
    onOpenApp(appId)
    onClose()
  }

  const openAppMenu = (e: MouseEvent, app: AppDefinition) => {
    e.preventDefault()
    e.stopPropagation()
    const isPinnedToDock = dockPinnedIds.includes(app.id)
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          id: 'open',
          label: `Open ${app.name}`,
          onSelect: () => launch(app.id),
        },
        {
          id: 'pin-dock',
          label: isPinnedToDock ? 'Unpin from Dock' : 'Pin to Dock',
          onSelect: () => onTogglePinApp(app.id),
        },
      ],
    })
  }

  return (
    <>
      <div
        ref={menuRef}
        role="dialog"
        aria-label="Start menu"
        onClick={() => setContextMenu(null)}
        className="nx-glass-panel fixed top-11 left-3 z-[90] flex max-h-[540px] w-[min(390px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl"
      >
        {/* Search */}
        <div className="mx-4 mt-4 mb-2 flex h-10 shrink-0 items-center gap-2.5 rounded-xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-3">
          <OsIcon name="search" className="h-4 w-4 text-[var(--nx-text-tertiary)]" />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search apps and settings..."
            className="h-full flex-1 bg-transparent text-[13px] text-[var(--nx-text-primary)] placeholder:text-[var(--nx-text-tertiary)] focus:outline-none"
          />
        </div>

        {/* Body */}
        <div className="nx-scroll flex-1 space-y-5 overflow-y-auto px-4 py-2">
          {query.trim() ? (
            <div>
              <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-[var(--nx-text-tertiary)] uppercase">
                Search Results
              </h3>
              {searchResults.length === 0 ? (
                <div className="py-6 text-center text-[13px] text-[var(--nx-text-tertiary)]">
                  No matching applications found.
                </div>
              ) : (
                <div className="space-y-1">
                  {searchResults.map((app) => {
                    const isPinnedToDock = dockPinnedIds.includes(app.id)
                    return (
                      <div
                        key={app.id}
                        onContextMenu={(e) => openAppMenu(e, app)}
                        className="group flex items-center gap-1 rounded-xl pr-1 transition-colors hover:bg-[var(--nx-surface-glass)]"
                      >
                        <button
                          type="button"
                          onClick={() => launch(app.id)}
                          className="flex min-w-0 flex-1 items-center gap-3 px-2.5 py-2 text-left"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--nx-surface-glass-strong)] text-[var(--nx-accent-strong)]">
                            <OsIcon name={app.icon} className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium">{app.name}</div>
                            <div className="truncate text-[11px] text-[var(--nx-text-tertiary)]">
                              {app.description}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePinApp(app.id)}
                          className={`shrink-0 rounded-lg px-2 py-1 text-[11px] transition-opacity ${
                            isPinnedToDock
                              ? 'bg-[color-mix(in_srgb,var(--nx-accent)_16%,transparent)] text-[var(--nx-accent-strong)]'
                              : 'text-[var(--nx-text-secondary)] opacity-0 group-hover:opacity-100 hover:bg-[var(--nx-surface-glass-strong)]'
                          }`}
                        >
                          {isPinnedToDock ? 'Pinned' : 'Pin'}
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          ) : (
            <>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold tracking-wider text-[var(--nx-text-tertiary)] uppercase">
                    All Apps
                  </h3>
                  <span className="text-[10px] text-[var(--nx-text-tertiary)]">
                    Right-click to pin to Dock
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {pinnedApps.map((app) => {
                    const isPinnedToDock = dockPinnedIds.includes(app.id)
                    return (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => launch(app.id)}
                        onContextMenu={(e) => openAppMenu(e, app)}
                        className="relative flex flex-col items-center justify-center gap-2 rounded-xl border border-transparent bg-[var(--nx-surface-glass)] px-1 py-3 transition-colors hover:border-[var(--nx-surface-border)] hover:bg-[var(--nx-surface-glass-strong)]"
                      >
                        {isPinnedToDock && (
                          <span
                            title="Pinned to Dock"
                            className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[var(--nx-accent)]"
                          />
                        )}
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--nx-surface-glass-strong)] text-[var(--nx-text-primary)]">
                          <OsIcon name={app.icon} className="h-5 w-5" />
                        </span>
                        <span className="line-clamp-2 text-center text-[11px] leading-[1.3] text-[var(--nx-text-primary)]">
                          {app.name}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-[var(--nx-text-tertiary)] uppercase">
                  Recent
                </h3>
                <div className="space-y-1">
                  {recentApps.map((app) => {
                    const isPinnedToDock = dockPinnedIds.includes(app.id)
                    return (
                      <div
                        key={app.id}
                        onContextMenu={(e) => openAppMenu(e, app)}
                        className="group flex items-center gap-1 rounded-xl pr-1 transition-colors hover:bg-[var(--nx-surface-glass)]"
                      >
                        <button
                          type="button"
                          onClick={() => launch(app.id)}
                          className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--nx-surface-glass-strong)]">
                            <OsIcon name={app.icon} className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-medium">{app.name}</div>
                            <div className="truncate text-[11px] text-[var(--nx-text-tertiary)]">
                              {app.category}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePinApp(app.id)}
                          className={`shrink-0 rounded-lg px-2 py-1 text-[11px] transition-opacity ${
                            isPinnedToDock
                              ? 'bg-[color-mix(in_srgb,var(--nx-accent)_16%,transparent)] text-[var(--nx-accent-strong)]'
                              : 'text-[var(--nx-text-secondary)] opacity-0 group-hover:opacity-100 hover:bg-[var(--nx-surface-glass-strong)]'
                          }`}
                        >
                          {isPinnedToDock ? 'Pinned' : 'Pin'}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 items-center justify-between border-t border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass)] px-4 py-3">
          <div className="flex items-center gap-2 text-[13px] font-semibold">
            <OsIcon name="nexos" className="h-4 w-4" />
            <span>NexOS</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Restart NexOS"
              aria-label="Restart NexOS"
              onClick={() => {
                onClose()
                onPowerAction('restart')
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--nx-text-secondary)] transition-colors hover:bg-[var(--nx-surface-glass-strong)] hover:text-[var(--nx-text-primary)]"
            >
              <OsIcon name="restart" className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Shut down NexOS"
              aria-label="Shut down NexOS"
              onClick={() => {
                onClose()
                onPowerAction('shutdown')
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--nx-text-secondary)] transition-colors hover:bg-[var(--nx-surface-glass-strong)] hover:text-[var(--nx-text-primary)]"
            >
              <OsIcon name="power" className="h-4 w-4" />
            </button>
          </div>
        </footer>
      </div>

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}
    </>
  )
}

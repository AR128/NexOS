import { useState, type DragEvent, type MouseEvent } from 'react'
import { APP_REGISTRY } from '../../data/apps'
import type { AppId, ContextMenuItem, WindowInstance } from '../../types/os'
import { ContextMenu } from '../common/ContextMenu'
import { OsIcon } from '../icons/OsIcons'

interface DockProps {
  pinnedIds: AppId[]
  windows: WindowInstance[]
  activeWindowId: string | null
  hasMaximizedWindow: boolean
  onOpenApp: (appId: AppId) => void
  onSelectTaskbarWindow: (windowId: string) => void
  onMinimizeWindow: (windowId: string) => void
  onCloseWindow: (windowId: string) => void
  onTogglePinApp: (appId: AppId) => void
  onReorderPinnedApp: (fromAppId: AppId, toAppId: AppId) => void
  onResetPinned: () => void
}

export function Taskbar({
  pinnedIds,
  windows,
  activeWindowId,
  hasMaximizedWindow,
  onOpenApp,
  onSelectTaskbarWindow,
  onMinimizeWindow,
  onCloseWindow,
  onTogglePinApp,
  onReorderPinnedApp,
  onResetPinned,
}: DockProps) {
  const [hovered, setHovered] = useState(false)
  const [dockTooltip, setDockTooltip] = useState<{ label: string; x: number } | null>(null)
  const [draggingAppId, setDraggingAppId] = useState<AppId | null>(null)
  const [dragOverAppId, setDragOverAppId] = useState<AppId | null>(null)
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    items: ContextMenuItem[]
  } | null>(null)

  const pinnedDockApps = pinnedIds
    .map((id) => APP_REGISTRY.find((app) => app.id === id))
    .filter((app): app is NonNullable<typeof app> => Boolean(app))

  const primaryPinnedWindowIds = new Set<string>()
  const pinnedEntries = pinnedDockApps.map((app) => {
    const appWindows = windows.filter((w) => w.appId === app.id)
    const primary =
      appWindows.find((w) => w.id === activeWindowId) ?? appWindows[0] ?? null
    if (primary) primaryPinnedWindowIds.add(primary.id)
    return { app, appWindows, primary }
  })

  const extraOpenWindows = windows.filter((w) => !primaryPinnedWindowIds.has(w.id))
  const dockVisible = !hasMaximizedWindow || hovered || contextMenu !== null

  const openWindowContextMenu = (
    e: MouseEvent,
    win: WindowInstance,
    isPinned: boolean,
    allowNewInstance = false,
  ) => {
    e.preventDefault()
    e.stopPropagation()
    const items: ContextMenuItem[] = [
      {
        id: 'toggle',
        label: win.minimized ? `Restore ${win.title}` : `Minimize ${win.title}`,
        onSelect: () => {
          if (win.minimized) onSelectTaskbarWindow(win.id)
          else onMinimizeWindow(win.id)
        },
      },
      ...(allowNewInstance
        ? [
            {
              id: 'new',
              label: 'New Window',
              onSelect: () => onOpenApp(win.appId),
            },
          ]
        : []),
      {
        id: 'pin',
        label: isPinned ? 'Unpin from Dock' : 'Pin to Dock',
        separatorBefore: true,
        onSelect: () => onTogglePinApp(win.appId),
      },
      {
        id: 'close',
        label: `Close ${win.title}`,
        separatorBefore: true,
        onSelect: () => onCloseWindow(win.id),
      },
    ]
    setContextMenu({ x: e.clientX, y: e.clientY, items })
  }

  const openAppContextMenu = (e: MouseEvent, appId: AppId, name: string) => {
    e.preventDefault()
    e.stopPropagation()
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          id: 'open',
          label: `Open ${name}`,
          onSelect: () => onOpenApp(appId),
        },
        {
          id: 'unpin',
          label: 'Unpin from Dock',
          separatorBefore: true,
          onSelect: () => onTogglePinApp(appId),
        },
        {
          id: 'reset-dock',
          label: 'Reset Default Dock',
          onSelect: onResetPinned,
        },
      ],
    })
  }

  const handleDockDragStart = (appId: AppId, e: DragEvent<HTMLButtonElement>) => {
    setDraggingAppId(appId)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', appId)
  }

  const handleDockDragOver = (targetAppId: AppId, e: DragEvent<HTMLButtonElement>) => {
    if (!draggingAppId || draggingAppId === targetAppId) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (dragOverAppId !== targetAppId) {
      setDragOverAppId(targetAppId)
    }
  }

  const handleDockDrop = (targetAppId: AppId, e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault()
    if (draggingAppId && draggingAppId !== targetAppId) {
      onReorderPinnedApp(draggingAppId, targetAppId)
    }
    setDraggingAppId(null)
    setDragOverAppId(null)
  }

  const handleDockDragEnd = () => {
    setDraggingAppId(null)
    setDragOverAppId(null)
  }

  const hasAnyItem = pinnedEntries.length > 0 || extraOpenWindows.length > 0

  return (
    <>
      {hasMaximizedWindow && (
        <div
          aria-hidden="true"
          onMouseEnter={() => setHovered(true)}
          className="fixed inset-x-0 bottom-0 z-20 h-3"
        />
      )}

      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => {
          setHovered(false)
          setDockTooltip(null)
        }}
        className={`pointer-events-none fixed inset-x-0 bottom-2.5 z-20 flex justify-center px-3 transition-all duration-200 ease-out ${
          dockVisible
            ? 'translate-y-0 opacity-100'
            : 'translate-y-[calc(100%+16px)] opacity-0'
        }`}
      >
        {dockTooltip && dockVisible && (
          <div
            style={{ left: `${dockTooltip.x}px` }}
            className="pointer-events-none fixed bottom-16 z-30 -translate-x-1/2 whitespace-nowrap rounded-md border border-[var(--nx-surface-border)] bg-[var(--nx-panel-bg-solid)] px-2.5 py-1 text-[11px] font-medium text-[var(--nx-text-primary)] shadow-lg"
          >
            {dockTooltip.label}
          </div>
        )}
        <nav
          aria-label="NexOS Dock"
          onContextMenu={(e) => {
            if ((e.target as HTMLElement).closest('button')) return
            e.preventDefault()
            e.stopPropagation()
            setContextMenu({
              x: e.clientX,
              y: e.clientY,
              items: [
                {
                  id: 'reset-dock',
                  label: 'Reset Default Dock',
                  onSelect: onResetPinned,
                },
              ],
            })
          }}
          className={`nx-glass-dock nx-scroll flex max-w-[calc(100vw-24px)] items-center gap-1.5 overflow-x-auto rounded-2xl px-2.5 py-1.5 ${
            dockVisible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          {!hasAnyItem && (
            <button
              type="button"
              onClick={onResetPinned}
              className="px-3 py-1.5 text-xs text-[var(--nx-text-secondary)] hover:text-[var(--nx-text-primary)]"
            >
              Dock empty — click to restore defaults
            </button>
          )}

          {pinnedEntries.map(({ app, appWindows, primary }) => {
            const isActive = Boolean(
              primary && !primary.minimized && primary.id === activeWindowId,
            )
            const statusSuffix = primary
              ? primary.minimized
                ? ' (Minimized)'
                : ' (Open)'
              : ''
            const isDragTarget = dragOverAppId === app.id && draggingAppId !== app.id

            return (
              <button
                key={app.id}
                type="button"
                draggable
                data-dock-app={app.id}
                data-dock-window={primary?.id}
                title={`${primary?.title ?? app.name}${statusSuffix}`}
                aria-label={`${primary?.title ?? app.name}${statusSuffix}`}
                onDragStart={(e) => handleDockDragStart(app.id, e)}
                onDragOver={(e) => handleDockDragOver(app.id, e)}
                onDrop={(e) => handleDockDrop(app.id, e)}
                onDragEnd={handleDockDragEnd}
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect()
                  setDockTooltip({
                    label: primary?.title ?? app.name,
                    x: rect.left + rect.width / 2,
                  })
                }}
                onMouseLeave={() => setDockTooltip(null)}
                onClick={() =>
                  primary ? onSelectTaskbarWindow(primary.id) : onOpenApp(app.id)
                }
                onContextMenu={(e) =>
                  primary
                    ? openWindowContextMenu(e, primary, true, app.id === 'notepad')
                    : openAppContextMenu(e, app.id, app.name)
                }
                className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all duration-150 hover:-translate-y-1.5 hover:scale-105 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-accent)] ${
                  isActive
                    ? 'bg-white/12 text-[var(--nx-accent-strong)]'
                    : 'text-[var(--nx-text-primary)]'
                } ${isDragTarget ? 'ring-2 ring-[var(--nx-accent)] bg-white/15' : ''} ${
                  draggingAppId === app.id ? 'opacity-45' : ''
                }`}
              >
                <OsIcon name={app.icon} className="h-5 w-5" />
                {appWindows.length > 0 && (
                  <span
                    className={`absolute -bottom-0.5 h-1 rounded-full transition-all ${
                      isActive
                        ? 'w-3 bg-[var(--nx-accent)]'
                        : 'w-1.5 bg-[var(--nx-text-secondary)]'
                    }`}
                  />
                )}
              </button>
            )
          })}

          {pinnedEntries.length > 0 && extraOpenWindows.length > 0 && (
            <span className="mx-1 h-6 w-px shrink-0 bg-[var(--nx-surface-border)]" />
          )}

          {extraOpenWindows.map((win) => {
            const isActive = !win.minimized && win.id === activeWindowId
            const statusSuffix = win.minimized ? ' (Minimized)' : ' (Open)'
            return (
              <button
                key={win.id}
                type="button"
                data-dock-window={win.id}
                title={`${win.title}${statusSuffix}`}
                aria-label={`${win.title}${statusSuffix}`}
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect()
                  setDockTooltip({
                    label: win.title,
                    x: rect.left + rect.width / 2,
                  })
                }}
                onMouseLeave={() => setDockTooltip(null)}
                onClick={() => onSelectTaskbarWindow(win.id)}
                onContextMenu={(e) =>
                  openWindowContextMenu(
                    e,
                    win,
                    pinnedIds.includes(win.appId),
                    win.appId === 'notepad',
                  )
                }
                className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all duration-150 hover:-translate-y-1.5 hover:scale-105 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-accent)] ${
                  isActive
                    ? 'bg-white/12 text-[var(--nx-accent-strong)]'
                    : win.minimized
                      ? 'text-[var(--nx-text-secondary)] opacity-75'
                      : 'text-[var(--nx-text-primary)]'
                }`}
              >
                <OsIcon name={win.icon} className="h-5 w-5" />
                <span
                  className={`absolute -bottom-0.5 h-1 rounded-full transition-all ${
                    isActive
                      ? 'w-3 bg-[var(--nx-accent)]'
                      : 'w-1.5 bg-[var(--nx-text-secondary)]'
                  }`}
                />
              </button>
            )
          })}
        </nav>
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

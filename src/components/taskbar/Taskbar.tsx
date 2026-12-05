import { APP_REGISTRY } from '../../data/apps'
import { DEFAULT_PINNED_DOCK_IDS } from '../../storage/shellSettings'
import type { AppId, WindowInstance } from '../../types/os'
import { OsIcon } from '../icons/OsIcons'

interface DockProps {
  windows: WindowInstance[]
  activeWindowId: string | null
  pinnedAppIds?: AppId[]
  onOpenApp: (appId: AppId) => void
  onSelectTaskbarWindow: (windowId: string) => void
}

export function Taskbar({
  windows,
  activeWindowId,
  pinnedAppIds = DEFAULT_PINNED_DOCK_IDS,
  onOpenApp,
  onSelectTaskbarWindow,
}: DockProps) {
  const pinnedDockApps = pinnedAppIds.map((id) =>
    APP_REGISTRY.find((app) => app.id === id),
  ).filter((app): app is NonNullable<typeof app> => Boolean(app))

  const extraOpenWindows = windows.filter((w) => !pinnedAppIds.includes(w.appId))

  return (
    <div className="pointer-events-none relative z-20 mb-2.5 flex shrink-0 justify-center px-4">
      <nav
        aria-label="NexOS Dock"
        className="nx-glass-dock pointer-events-auto flex items-center gap-1.5 rounded-2xl px-2.5 py-1.5"
      >
        {pinnedDockApps.map((app) => {
          const openWin = windows.find((w) => w.appId === app.id)
          const isActive = Boolean(openWin && !openWin.minimized && openWin.id === activeWindowId)

          return (
            <button
              key={app.id}
              type="button"
              title={app.name}
              aria-label={app.name}
              onClick={() =>
                openWin ? onSelectTaskbarWindow(openWin.id) : onOpenApp(app.id)
              }
              className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-150 hover:-translate-y-1 hover:bg-white/10 ${
                isActive ? 'bg-white/12 text-[var(--nx-accent-strong)]' : 'text-[var(--nx-text-primary)]'
              }`}
            >
              <OsIcon name={app.icon} className="h-5 w-5" />
              {openWin && (
                <span
                  className={`absolute -bottom-0.5 h-1 rounded-full transition-all ${
                    isActive ? 'w-3 bg-[var(--nx-accent)]' : 'w-1 bg-[var(--nx-text-secondary)]'
                  }`}
                />
              )}
            </button>
          )
        })}

        {extraOpenWindows.length > 0 && (
          <>
            <span className="mx-1 h-6 w-px bg-[var(--nx-surface-border)]" />
            {extraOpenWindows.map((win) => {
              const isActive = !win.minimized && win.id === activeWindowId
              return (
                <button
                  key={win.id}
                  type="button"
                  title={win.title}
                  aria-label={win.title}
                  onClick={() => onSelectTaskbarWindow(win.id)}
                  className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-150 hover:-translate-y-1 hover:bg-white/10 ${
                    isActive ? 'bg-white/12 text-[var(--nx-accent-strong)]' : 'text-[var(--nx-text-primary)]'
                  }`}
                >
                  <OsIcon name={win.icon} className="h-5 w-5" />
                  <span
                    className={`absolute -bottom-0.5 h-1 rounded-full transition-all ${
                      isActive ? 'w-3 bg-[var(--nx-accent)]' : 'w-1 bg-[var(--nx-text-secondary)]'
                    }`}
                  />
                </button>
              )
            })}
          </>
        )}
      </nav>
    </div>
  )
}

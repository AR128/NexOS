import { useCallback, useEffect, useState } from 'react'
import { DesktopGrid } from './components/desktop/DesktopGrid'
import { DesktopWallpaper } from './components/desktop/DesktopWallpaper'
import { OsIcon } from './components/icons/OsIcons'
import { StartMenu } from './components/taskbar/StartMenu'
import type { TrayPanelId } from './components/taskbar/SystemTray'
import { Taskbar } from './components/taskbar/Taskbar'
import { TopBar } from './components/taskbar/TopBar'
import { WindowLayer } from './components/windows/WindowLayer'
import { INITIAL_NOTIFICATIONS, WALLPAPER_PRESETS } from './data/apps'
import { useThemeSettings } from './hooks/useThemeSettings'
import { useWindowManager } from './hooks/useWindowManager'
import type { NotificationItem } from './types/os'

type PowerState = 'running' | 'restarting' | 'shutdown'

export default function App() {
  const {
    settings,
    setTheme,
    setAccent,
    setWallpaper,
    toggleTransparency,
    toggleDesktopLabels,
    setDim,
  } = useThemeSettings()

  const {
    windows,
    activeWindowId,
    recentAppIds,
    openApp,
    focusWindow,
    toggleTaskbarWindow,
    minimizeWindow,
    toggleMaximizeWindow,
    moveWindow,
    closeWindow,
  } = useWindowManager()

  const [startMenuOpen, setStartMenuOpen] = useState(false)
  const [activeTrayPanel, setActiveTrayPanel] = useState<TrayPanelId>(null)
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS)
  const [powerState, setPowerState] = useState<PowerState>('running')

  const handleToggleStartMenu = useCallback(() => {
    setActiveTrayPanel(null)
    setStartMenuOpen((prev) => !prev)
  }, [])

  const handleToggleTrayPanel = useCallback((panel: Exclude<TrayPanelId, null>) => {
    setStartMenuOpen(false)
    setActiveTrayPanel((prev) => (prev === panel ? null : panel))
  }, [])

  const handleCycleWallpaper = useCallback(() => {
    const idx = WALLPAPER_PRESETS.findIndex((wp) => wp.id === settings.wallpaper)
    const next = WALLPAPER_PRESETS[(idx + 1) % WALLPAPER_PRESETS.length]
    setWallpaper(next.id)
  }, [settings.wallpaper, setWallpaper])

  const handlePowerAction = useCallback((action: 'restart' | 'shutdown') => {
    setStartMenuOpen(false)
    setActiveTrayPanel(null)
    if (action === 'restart') {
      setPowerState('restarting')
      window.setTimeout(() => setPowerState('running'), 900)
    } else {
      setPowerState('shutdown')
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault()
        openApp('terminal')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [openApp])

  const activeWindowTitle =
    windows.find((w) => w.id === activeWindowId && !w.minimized)?.title ?? null

  if (powerState !== 'running') {
    return (
      <main className="relative flex h-screen w-screen flex-col items-center justify-center gap-5 overflow-hidden bg-[var(--nx-bg-base)] text-[var(--nx-text-primary)]">
        <DesktopWallpaper preset={settings.wallpaper} dim={0.35} />
        <div className="nx-glass-panel relative z-10 flex flex-col items-center gap-4 rounded-2xl p-8 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--nx-surface-border)] bg-[var(--nx-surface-glass-strong)]">
            <OsIcon name="nexos" className="h-9 w-9" />
          </div>
          <h1 className="text-xl font-semibold">
            {powerState === 'restarting' ? 'Restarting NexOS...' : 'NexOS is shut down'}
          </h1>
          <p className="max-w-sm text-sm text-[var(--nx-text-secondary)]">
            {powerState === 'restarting'
              ? 'Saving your preferences and reloading the desktop workspace.'
              : 'Your session is paused. Click below to start NexOS again.'}
          </p>
          {powerState === 'shutdown' && (
            <button
              type="button"
              onClick={() => setPowerState('running')}
              className="mt-1 rounded-xl bg-[var(--nx-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--nx-text-on-accent)] transition-opacity hover:opacity-90"
            >
              Start NexOS
            </button>
          )}
        </div>
      </main>
    )
  }

  return (
    <main className="relative flex h-screen w-screen flex-col overflow-hidden">
      <DesktopWallpaper preset={settings.wallpaper} dim={settings.dim} />

      <TopBar
        startMenuOpen={startMenuOpen}
        activePanel={activeTrayPanel}
        activeWindowTitle={activeWindowTitle}
        settings={settings}
        notifications={notifications}
        onToggleStartMenu={handleToggleStartMenu}
        onToggleTrayPanel={handleToggleTrayPanel}
        onCloseTrayPanel={() => setActiveTrayPanel(null)}
        onDismissNotification={(id) =>
          setNotifications((prev) => prev.filter((item) => item.id !== id))
        }
        onClearNotifications={() => setNotifications([])}
        onOpenApp={openApp}
        onSetTheme={setTheme}
        onSetAccent={setAccent}
        onSetWallpaper={setWallpaper}
        onToggleTransparency={toggleTransparency}
        onToggleLabels={toggleDesktopLabels}
        onSetDim={setDim}
      />

      <DesktopGrid
        showLabels={settings.showDesktopLabels}
        onOpenApp={openApp}
        onToggleLabels={toggleDesktopLabels}
        onToggleTheme={() => setTheme(settings.theme === 'dark' ? 'light' : 'dark')}
        onCycleWallpaper={handleCycleWallpaper}
      />

      <WindowLayer
        windows={windows}
        activeWindowId={activeWindowId}
        settings={settings}
        onFocus={focusWindow}
        onMinimize={minimizeWindow}
        onToggleMaximize={toggleMaximizeWindow}
        onClose={closeWindow}
        onMove={moveWindow}
        onOpenApp={openApp}
        onSetTheme={setTheme}
        onSetAccent={setAccent}
        onSetWallpaper={setWallpaper}
        onToggleTransparency={toggleTransparency}
        onToggleLabels={toggleDesktopLabels}
      />

      <StartMenu
        open={startMenuOpen}
        recentAppIds={recentAppIds}
        onClose={() => setStartMenuOpen(false)}
        onOpenApp={openApp}
        onPowerAction={handlePowerAction}
      />

      <Taskbar
        windows={windows}
        activeWindowId={activeWindowId}
        onOpenApp={openApp}
        onSelectTaskbarWindow={toggleTaskbarWindow}
      />
    </main>
  )
}
